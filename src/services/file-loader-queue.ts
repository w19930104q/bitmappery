/**
 * The MIT License (MIT)
 *
 * Igor Zinken 2020-2021 - https://www.igorski.nl
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 * the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import { loader, type Size } from "zcanvas";
import { blobToResource, disposeResource } from "@/utils/resource-manager";
import FileToResourceWorker from "@/workers/image-file-to-resource.worker?worker";

type ImageLoadRequest = {
    id: number;
    name: string;
    blobUrl?: string;
    result?: SizedResource;
    error?: Error;
    success: ( data: SizedResource ) => void;
    failure: ( error: Error ) => void;
};
const imageLoadQueue: ImageLoadRequest[] = [];
let nextRequestId = 0;

export type SizedResource = {
    source: string; // Blob/remote URL
    size: Size;
};

type FileLoadCallback = ( file: File, data: SizedResource ) => void;

type WorkerSuccessMessage = {
    cmd: "loadComplete";
    id: number;
    blobUrl: string;
    width: number;
    height: number;
};

type WorkerErrorMessage = {
    cmd: "loadError";
    id: number;
    file?: string;
    blobUrl?: string;
    error?: Error;
};

type WorkerMessage = WorkerSuccessMessage | WorkerErrorMessage;

/**
 * We can use a Worker to load the files to bitmaps so we can retrieve
 * their dimensions upfront. This requires createImageBitmap() availability.
 * Using this has yielded a speedup of 350 % in Chrome.
 * Ironically, Safari yields a 3500 % speedup without the Worker. Eitherway,
 * loading large queues should maintain responsiveness of the application.
 */
let _worker: Worker = undefined;
const getWorker = (): Worker => {
    if ( _worker === undefined && typeof window.createImageBitmap === "function" ) {
        _worker = new FileToResourceWorker();
        _worker.onmessage = handleWorkerMessage;
    }
    return _worker;
};

/**
 * Load a list of image files while preserving their request order for callbacks.
 * The Worker can decode the files concurrently, but completed results are released
 * to the main execution stack in order.
 * Each File will generate a Blob URL pointing to the resource and contain
 * a size description in the form of image width and height.
 *
 * @param {File[]} fileList of images
 * @param {FileLoadCallback} callback to execute for each loaded file
 */
export const loadImageFiles = ( fileList: File[], callback: FileLoadCallback ): Promise<void[]> => {
    const promises: Promise<void>[] = [];
    for ( let i = 0; i < fileList.length; ++i ) {
        const file = fileList[ i ];
        promises.push( loadFile( file, callback ));
    }
    return Promise.all( promises );
};

/* internal methods */

function loadFile( file: File, callback: FileLoadCallback ): Promise<void> {
    const request = createRequest( file, callback );
    const worker = getWorker();
    if ( worker ) {
        worker.postMessage({ cmd: "loadImageFile", id: request.id, file });
        return request.promise;
    } else {
        // TODO eventually this can be removed (all should be using Worker)
        // there is duplicate loadImage() here and in image-to-document-manager
        return ( async () => {
            let source;
            try {
                source = blobToResource( file );
                const { size } = await loader.loadImage( source );
                resolveRequest( request.id, { source, size });
            } catch ( error ) {
                disposeResource( source );
                rejectRequest( request.id, file.name, toError( error ), source );
            }
        })();
    }
}

function handleWorkerMessage({ data }: MessageEvent<WorkerMessage> ): void {
    if ( data.cmd === "loadComplete" ) {
        resolveRequest( data.id, {
            source: data.blobUrl,
            size: { width: data.width, height: data.height },
        });
    } else {
        rejectRequest( data.id, data.file, data.error, data.blobUrl );
    }
}

function createRequest( file: File, callback: FileLoadCallback ): ImageLoadRequest & { promise: Promise<void> } {
    const id = ++nextRequestId;
    const request = {
        id,
        name: file.name,
        success: undefined as ( data: SizedResource ) => void,
        failure: undefined as ( error: Error ) => void,
        promise: undefined as Promise<void>,
    };
    request.promise = new Promise(( resolve, reject ) => {
        request.success = ( data: SizedResource ) => {
            callback( file, data );
            resolve();
        };
        request.failure = ( error: Error ) => reject( error );
    });
    imageLoadQueue.push( request );
    return request;
}

function resolveRequest( id: number, data: SizedResource ): void {
    const request = findRequest( id );
    if ( !request ) {
        return;
    }
    request.result = data;
    request.blobUrl = data.source;
    processReadyRequests();
}

function rejectRequest( id: number, fileName: string, error: Error, blobUrl?: string ): void {
    const request = findRequest( id );
    if ( !request ) {
        return;
    }
    request.blobUrl = blobUrl;
    request.error = error || new Error( `Unable to load ${fileName || request.name}` );
    processReadyRequests();
}

function findRequest( id: number ): ImageLoadRequest | undefined {
    return imageLoadQueue.find(({ id: requestId }) => requestId === id );
}

function processReadyRequests(): void {
    while ( imageLoadQueue.length > 0 ) {
        const [ request ] = imageLoadQueue;
        if ( request.result === undefined && request.error === undefined ) {
            return;
        }
        imageLoadQueue.shift();
        if ( request.result ) {
            request.success( request.result );
        } else {
            if ( request.blobUrl ) {
                disposeResource( request.blobUrl );
            }
            request.failure( request.error );
        }
    }
}

function toError( error: unknown ): Error {
    return error instanceof Error ? error : new Error( String( error ));
}

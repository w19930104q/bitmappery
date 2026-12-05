import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockWorker = {
    onmessage: (( event: { data: unknown } ) => void ) | null;
    postMessage: ReturnType<typeof vi.fn>;
};
const mockWorkerInstances: MockWorker[] = [];
const mockBlobToResource = vi.fn();
const mockDisposeResource = vi.fn();
const mockLoadImage = vi.fn();

vi.mock( "zcanvas", () => ({
    loader: {
        loadImage: ( ...args: unknown[] ) => mockLoadImage( ...args ),
    },
}));

vi.mock( "@/workers/image-file-to-resource.worker?worker", () => ({
    default: vi.fn( function() {
        const worker: MockWorker = { onmessage: null, postMessage: vi.fn() };
        mockWorkerInstances.push( worker );
        return worker;
    }),
}));

vi.mock( "@/utils/resource-manager", () => ({
    blobToResource: ( ...args: unknown[] ) => mockBlobToResource( ...args ),
    disposeResource: ( ...args: unknown[] ) => mockDisposeResource( ...args ),
}));

describe( "File loader queue", () => {
    const originalCreateImageBitmap = window.createImageBitmap;
    let loadImageFiles: typeof import( "@/services/file-loader-queue" ).loadImageFiles;

    function createFile( name: string, type = "image/png" ): File {
        return new File([ new Uint8Array([ 1 ]) ], name, { type });
    }

    function emit( worker: MockWorker, data: Record<string, unknown> ): void {
        worker.onmessage({ data });
    }

    beforeEach(() => {
        mockWorkerInstances.length = 0;
        window.createImageBitmap = vi.fn();
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
        vi.resetModules();
    });

    beforeEach(async () => {
        ({ loadImageFiles } = await import( "@/services/file-loader-queue" ));
    });

    it( "associates each result with its own request when file names are identical", async () => {
        const files = [ createFile( "image.png" ), createFile( "image.png" ) ];
        const callback = vi.fn();

        const loading = loadImageFiles( files, callback );
        const worker = mockWorkerInstances[ 0 ];

        expect( worker.postMessage ).toHaveBeenNthCalledWith( 1, {
            cmd: "loadImageFile",
            id: 1,
            file: files[ 0 ],
        });
        expect( worker.postMessage ).toHaveBeenNthCalledWith( 2, {
            cmd: "loadImageFile",
            id: 2,
            file: files[ 1 ],
        });

        emit( worker, {
            cmd: "loadComplete",
            id: 2,
            file: files[ 1 ].name,
            blobUrl: "blob:second",
            width: 200,
            height: 300,
        });
        emit( worker, {
            cmd: "loadComplete",
            id: 1,
            file: files[ 0 ].name,
            blobUrl: "blob:first",
            width: 100,
            height: 150,
        });

        await loading;

        expect( callback ).toHaveBeenNthCalledWith( 1, files[ 0 ], {
            source: "blob:first",
            size: { width: 100, height: 150 },
        });
        expect( callback ).toHaveBeenNthCalledWith( 2, files[ 1 ], {
            source: "blob:second",
            size: { width: 200, height: 300 },
        });
    });

    it( "keeps failures, successes and resource releases in request order", async () => {
        const files = [
            createFile( "image.png" ),
            createFile( "image.jpg", "image/jpeg" ),
            createFile( "image.webp", "image/webp" ),
        ];
        const callback = vi.fn();
        const failure = new Error( "invalid image" );

        const loading = loadImageFiles( files, callback );
        const worker = mockWorkerInstances[ 0 ];

        emit( worker, {
            cmd: "loadError",
            id: 1,
            file: files[ 0 ].name,
            blobUrl: "blob:broken",
            error: failure,
        });
        emit( worker, {
            cmd: "loadComplete",
            id: 3,
            file: files[ 2 ].name,
            blobUrl: "blob:third",
            width: 30,
            height: 40,
        });
        emit( worker, {
            cmd: "loadComplete",
            id: 2,
            file: files[ 1 ].name,
            blobUrl: "blob:second",
            width: 20,
            height: 25,
        });

        await expect( loading ).rejects.toEqual( failure );

        expect( mockDisposeResource ).toHaveBeenCalledTimes( 1 );
        expect( mockDisposeResource ).toHaveBeenCalledWith( "blob:broken" );
        expect( callback ).toHaveBeenNthCalledWith( 1, files[ 1 ], {
            source: "blob:second",
            size: { width: 20, height: 25 },
        });
        expect( callback ).toHaveBeenNthCalledWith( 2, files[ 2 ], {
            source: "blob:third",
            size: { width: 30, height: 40 },
        });
        expect( callback.mock.invocationCallOrder[ 0 ] )
            .toBeGreaterThan( mockDisposeResource.mock.invocationCallOrder[ 0 ]);
    });

    it( "keeps results separated for simultaneously imported image formats", async () => {
        const files = [
            createFile( "same-name.png", "image/png" ),
            createFile( "same-name.jpg", "image/jpeg" ),
            createFile( "same-name.webp", "image/webp" ),
        ];
        const callback = vi.fn();

        const loading = loadImageFiles( files, callback );
        const worker = mockWorkerInstances[ 0 ];

        emit( worker, {
            cmd: "loadComplete",
            id: 3,
            file: files[ 2 ].name,
            blobUrl: "blob:webp",
            width: 300,
            height: 330,
        });
        emit( worker, {
            cmd: "loadComplete",
            id: 1,
            file: files[ 0 ].name,
            blobUrl: "blob:png",
            width: 100,
            height: 110,
        });
        emit( worker, {
            cmd: "loadComplete",
            id: 2,
            file: files[ 1 ].name,
            blobUrl: "blob:jpg",
            width: 200,
            height: 220,
        });

        await loading;

        expect( callback ).toHaveBeenNthCalledWith( 1, files[ 0 ], {
            source: "blob:png",
            size: { width: 100, height: 110 },
        });
        expect( callback ).toHaveBeenNthCalledWith( 2, files[ 1 ], {
            source: "blob:jpg",
            size: { width: 200, height: 220 },
        });
        expect( callback ).toHaveBeenNthCalledWith( 3, files[ 2 ], {
            source: "blob:webp",
            size: { width: 300, height: 330 },
        });
    });
});

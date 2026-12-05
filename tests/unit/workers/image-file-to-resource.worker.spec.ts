import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockBlobToResource = vi.fn(( file: Blob ) => `blob:${( file as File ).name}`);
const mockDisposeResource = vi.fn();
const mockPostMessage = vi.fn();
const mockCreateImageBitmap = vi.fn();

vi.mock( "@/utils/resource-manager", () => ({
    blobToResource: ( file: Blob ) => mockBlobToResource( file ),
    disposeResource: ( url: string ) => mockDisposeResource( url ),
}));

describe( "Image file to resource worker", () => {
    const originalCreateImageBitmap = window.createImageBitmap;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.resetModules();
        window.createImageBitmap = mockCreateImageBitmap;
        mockCreateImageBitmap.mockReset();
    });

    afterEach(() => {
        window.createImageBitmap = originalCreateImageBitmap;
    });

    it( "returns the request id and Blob URL with its loaded dimensions", async () => {
        const file = new File([ new Uint8Array([ 1 ]) ], "image.png", { type: "image/png" });
        const imageBitmap = { width: 120, height: 240, close: vi.fn() };
        mockCreateImageBitmap.mockResolvedValue( imageBitmap );
        const postMessageSpy = vi.spyOn( self, "postMessage" ).mockImplementation( mockPostMessage );

        await import( "@/workers/image-file-to-resource.worker" );
        self.dispatchEvent( new MessageEvent( "message", {
            data: { cmd: "loadImageFile", id: 42, file },
        }));
        await Promise.resolve();
        await Promise.resolve();

        expect( mockCreateImageBitmap ).toHaveBeenCalledWith( file );
        expect( mockBlobToResource ).toHaveBeenCalledWith( file );
        expect( mockPostMessage ).toHaveBeenCalledWith({
            cmd: "loadComplete",
            id: 42,
            file: "image.png",
            blobUrl: "blob:image.png",
            width: 120,
            height: 240,
        });
        expect( mockDisposeResource ).not.toHaveBeenCalled();

        postMessageSpy.mockRestore();
    });

    it( "returns the request id and Blob URL when loading fails", async () => {
        const file = new File([ new Uint8Array([ 1 ]) ], "broken.png", { type: "image/png" });
        const error = new Error( "invalid bitmap" );
        mockCreateImageBitmap.mockRejectedValue( error );
        const postMessageSpy = vi.spyOn( self, "postMessage" ).mockImplementation( mockPostMessage );

        await import( "@/workers/image-file-to-resource.worker" );
        self.dispatchEvent( new MessageEvent( "message", {
            data: { cmd: "loadImageFile", id: 7, file },
        }));
        await Promise.resolve();
        await Promise.resolve();

        expect( mockPostMessage ).toHaveBeenCalledWith({
            cmd: "loadError",
            id: 7,
            file: "broken.png",
            blobUrl: "blob:broken.png",
            error,
        });
        expect( mockDisposeResource ).not.toHaveBeenCalled();

        postMessageSpy.mockRestore();
    });
});

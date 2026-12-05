import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockSelection, createStore, createMockZoomableCanvas, mockZCanvas } from "../mocks";

mockZCanvas();

const canvasServiceMocks = vi.hoisted(() => ({
    setInteractionSelection: vi.fn(),
}));

vi.mock( "@/services/canvas-service", () => ({
    getCanvasInstance: () => ({
        interactionPane: {
            setSelection: canvasServiceMocks.setInteractionSelection,
        },
    }),
}));

import DocumentFactory from "@/model/factories/document-factory";
import LayerFactory from "@/model/factories/layer-factory";
import { createRendererForLayer, flushRendererCache } from "@/model/factories/renderer-factory";
import {
    getLastShape,
    roundSelection,
    scaleSelection,
    scaleSelectionAxes,
    selectionToRectangle,
    syncSelection,
    translateSelection,
} from "@/utils/selection-util";

describe( "Selection utilities", () => {
    const selection = [
        [
            { x: 10, y: 5 },
            { x: 50, y: 5 },
            { x: 50, y: 55 },
            { x: 10, y: 55 }
        ], [
            { x: 25, y: 25 },
            { x: 75, y: 25 },
            { x: 75, y: 75 },
            { x: 25, y: 75 },
        ]
    ];

    afterEach(() => {
        flushRendererCache();
        canvasServiceMocks.setInteractionSelection.mockClear();
    });

    describe( "when calculating the bounding box rectangle for a selection", () => {
        it( "should be able to calculate the bounding box of a selection with a single Shape", () => {
            expect( selectionToRectangle( [ selection[ 1 ]] )).toEqual({
                left: 25,
                top: 25,
                width: 50,
                height: 50
            });
        });

        it( "should be able to calculate the bounding box of a selection with multiple Shapes", () => {
            expect( selectionToRectangle( selection )).toEqual({
                left: 10,
                top: 5,
                width: 65,
                height: 70
            });
        });
    });

    it( "should be able to round the Shape coordinates inside a selection", () => {
        expect( roundSelection([
            [
                { x: 4.25, y: 5.56 }, { x: 5.55, y: 5.56 }, { x: 5.55, y: 7.2 }, { x: 4.25, y: 5.56 },
            ],
            [
                { x: 2.25, y: 2.56 }, { x: 4.55, y: 5.56 }, { x: 4.55, y: 7.2 }, { x: 2.25, y: 5.56 },
            ]
        ])).toEqual([
            [
                { x: 4, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 7 }, { x: 4, y: 6 },
            ],
            [
                { x: 2, y: 3 }, { x: 5, y: 6 }, { x: 5, y: 7 }, { x: 2, y: 6 },
            ]
        ]);
    });

    it( "should be able to scale the Shapes inside a selection", () => {
        expect( scaleSelection( selection, 2 )).toEqual([
            [
                { x: -10, y: -20 },
                { x: 70,  y: -20 },
                { x: 70,  y: 80 },
                { x: -10, y: 80 }
            ], [
                { x: 0,   y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 100 },
                { x: 0,   y: 100 }
            ]
        ]);
    });

    it( "should scale selection coordinates from the document origin on independent axes", () => {
        const rectangularSelection = [[
            { x: 10, y: 20 },
            { x: 110, y: 20 },
            { x: 110, y: 120 },
            { x: 10, y: 120 },
            { x: 10, y: 20 },
        ]];

        expect( scaleSelectionAxes( rectangularSelection, 0.5, 0.25 )).toEqual([[
            { x: 5, y: 5 },
            { x: 55, y: 5 },
            { x: 55, y: 30 },
            { x: 5, y: 30 },
            { x: 5, y: 5 },
        ]]);
    });

    it( "should translate all selection coordinates by the Canvas alignment offset", () => {
        const rectangularSelection = [[
            { x: 100, y: 80 },
            { x: 300, y: 80 },
            { x: 300, y: 220 },
            { x: 100, y: 220 },
            { x: 100, y: 80 },
        ]];

        expect( translateSelection( rectangularSelection, -100, -75 )).toEqual([[
            { x: 0, y: 5 },
            { x: 200, y: 5 },
            { x: 200, y: 145 },
            { x: 0, y: 145 },
            { x: 0, y: 5 },
        ]]);
    });

    it( "should be able to retrieve the last shape in the selection", () => {
        expect( getLastShape( selection )).toEqual( selection.at( -1 ));
    });

    it( "should be able to synchronize a selection with a specific Layers renderer", () => {
        const store = createStore();
        // @ts-expect-error getters is readonly
        store.getters = {
            activeDocument: DocumentFactory.create(),
            activeLayer: LayerFactory.create(),
        };
        store.getters.activeDocument.activeSelection = createMockSelection();
        
        const renderer = createRendererForLayer( createMockZoomableCanvas(), store.getters.activeLayer, true );
        const setSelectionSpy = vi.spyOn( renderer, "setSelection" );

        syncSelection( store );

        expect( setSelectionSpy ).toHaveBeenCalledWith( store.getters.activeDocument );
        expect( canvasServiceMocks.setInteractionSelection ).toHaveBeenCalledWith(
            store.getters.activeDocument.activeSelection
        );
    });
});

/**
 * The MIT License (MIT)
 *
 * Igor Zinken 2021-2026 - https://www.igorski.nl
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
import { type Store } from "vuex";
import { type Rectangle } from "zcanvas";
import { type Shape, Selection } from "@/model/types/selection";
import { getRendererForLayer } from "@/model/factories/renderer-factory";
import { type BitMapperyState } from "@/store";
import { getCanvasInstance } from "@/services/canvas-service";
import { shapeToRectangle, roundShape, scaleShape } from "@/utils/shape-util";
import { translatePoints } from "@/math/point-math";

export const selectionToRectangle = ( selection: Selection ): Rectangle => {
    if ( selection.length === 1 ) {
        return shapeToRectangle( selection[ 0 ]);
    }

    const [ xCoords, yCoords ] = selection.reduce(( acc: number[][], shape: Shape ) => {
        acc[ 0 ].push( ...shape.map( s => s.x ));
        acc[ 1 ].push( ...shape.map( s => s.y ));
        return acc;
    }, [[], []] );

    const left = Math.min.apply( null, xCoords );
    const top  = Math.min.apply( null, yCoords );

    return {
        left,
        top,
        width  : Math.max.apply( null, xCoords ) - left,
        height : Math.max.apply( null, yCoords ) - top,
    };
};

export const roundSelection = ( selection: Selection ): Selection => {
    return selection.map(( shape: Shape ) => roundShape( shape ));
};

export const scaleSelection = ( selection: Selection, scale: number ): Selection => {
    return selection.map(( shape: Shape ) => scaleShape( shape, scale ));
};

/**
 * Maps selection coordinates by independent horizontal and vertical scales.
 * Unlike scaleSelection(), this scales relative to the document origin so a
 * selection follows a non-uniform Document resize together with layer content.
 */
export const scaleSelectionAxes = ( selection: Selection, scaleX: number, scaleY: number ): Selection => {
    return selection.map(( shape: Shape ) => shape.map(({ x, y }) => ({
        x: x * scaleX,
        y: y * scaleY,
    })));
};

/**
 * Moves all selection coordinates by the same offset used to reposition layers
 * when resizing the Canvas with a content alignment.
 */
export const translateSelection = ( selection: Selection, deltaX: number, deltaY: number ): Selection => {
    return selection.map(( shape: Shape ) => translatePoints( shape, deltaX, deltaY ));
};

export const getLastShape = ( selection: Selection ): Shape => {
    return selection[ selection.length - 1 ];
};

/**
 * Synchronises an update selection in the store
 * with any visual layers representing it
 */
export const syncSelection = ( store: Store<BitMapperyState> ): void => {
    const { getters } = store;
    if ( getters.activeLayer ) {
        getRendererForLayer( getters.activeLayer )?.setSelection( getters.activeDocument );
    }
    getCanvasInstance()?.interactionPane?.setSelection( getters.activeDocument?.activeSelection ?? [] );
};

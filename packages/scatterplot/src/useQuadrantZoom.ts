import { useState, useCallback, useEffect, useMemo, MouseEvent, KeyboardEvent } from 'react'
import { computeXYScalesForSeries, isReversibleScaleSpec, ScaleSpec } from '@nivo/scales'
import {
    ScatterPlotCommonProps,
    ScatterPlotDataProps,
    ScatterPlotDatum,
    ScatterPlotQuadrantId,
    ScatterPlotZoomBounds,
} from './types'

const boundsEqual = (a: ScatterPlotZoomBounds, b: ScatterPlotZoomBounds) =>
    a.x[0] === b.x[0] && a.x[1] === b.x[1] && a.y[0] === b.y[0] && a.y[1] === b.y[1]

export const useQuadrantZoom = <RawDatum extends ScatterPlotDatum>({
    data,
    xScaleSpec,
    yScaleSpec,
    width,
    height,
    origin,
    enableQuadrantZoom,
    zoomBounds: zoomBoundsFromProps,
    defaultZoomBounds = null,
    onQuadrantClick,
}: {
    data: ScatterPlotDataProps<RawDatum>['data']
    xScaleSpec: ScatterPlotCommonProps<RawDatum>['xScale']
    yScaleSpec: ScatterPlotCommonProps<RawDatum>['yScale']
    width: number
    height: number
    // when omitted, defaults to the center of the full data domain (see `resolvedOrigin` below)
    origin?: ScatterPlotCommonProps<RawDatum>['quadrantZoomOrigin']
    enableQuadrantZoom: boolean
    zoomBounds?: ScatterPlotZoomBounds | null
    defaultZoomBounds?: ScatterPlotZoomBounds | null
    onQuadrantClick?: ScatterPlotCommonProps<RawDatum>['onQuadrantClick']
}) => {
    const isControlled = typeof zoomBoundsFromProps !== 'undefined'

    const [internalZoomBounds, setInternalZoomBounds] = useState<ScatterPlotZoomBounds | null>(
        !isControlled ? defaultZoomBounds : null
    )

    const zoomBounds = isControlled ? (zoomBoundsFromProps ?? null) : internalZoomBounds

    // quadrant math (min/max override + scale.invert()) only makes sense for scale types with
    // a numeric domain: linear/log/symlog. point/band are ordinal (no invert), time's domain is
    // a Date (doesn't fit a [number, number] bounds tuple) - reuses the existing guard rather
    // than inventing a new one.
    const isZoomable = isReversibleScaleSpec(xScaleSpec) && isReversibleScaleSpec(yScaleSpec)

    // hook is always called (rules of hooks) - only the warning itself is gated to dev builds
    useEffect(() => {
        if (enableQuadrantZoom && !isZoomable && process.env.NODE_ENV !== 'production') {
            console.warn(
                "[@nivo/scatterplot] `enableQuadrantZoom` requires both `xScale` and `yScale` to be of type 'linear', 'log' or 'symlog'. Quadrant zoom is disabled for this chart; it's rendering with the default mesh interaction instead."
            )
        }
    }, [enableQuadrantZoom, isZoomable])

    // full (unzoomed) domain, used to derive the 4 quadrant boundaries relative to `origin`.
    // this duplicates one linear scan of `data` on top of what `useScatterPlot` already computes
    // for the (possibly narrower) rendered domain - only paid when `enableQuadrantZoom` is true.
    const { xScale: fullXScale, yScale: fullYScale } = useMemo(
        () =>
            computeXYScalesForSeries<{ id: string | number }, RawDatum>(
                data,
                xScaleSpec,
                yScaleSpec,
                width,
                height
            ),
        [data, xScaleSpec, yScaleSpec, width, height]
    )

    // when the consumer doesn't pass `origin`, default to the center of the actual (unzoomed)
    // data domain rather than a static `{ x: 0, y: 0 }` - a fixed origin silently collapses one
    // or more quadrants to zero size for any dataset that doesn't straddle zero on both axes
    // (e.g. all-positive data), producing a "click does nothing visible" experience instead of
    // failing loudly.
    const resolvedOrigin = useMemo((): { x: number; y: number } => {
        if (origin) return origin

        const [xMin, xMax] = fullXScale.domain() as [number, number]
        const [yMin, yMax] = fullYScale.domain() as [number, number]
        return { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 }
    }, [origin, fullXScale, fullYScale])

    const quadrants = useMemo(() => {
        if (!enableQuadrantZoom || !isZoomable) return null

        const [xMin, xMax] = fullXScale.domain() as [number, number]
        const [yMin, yMax] = fullYScale.domain() as [number, number]
        const { x: originX, y: originY } = resolvedOrigin

        const bounds: Record<ScatterPlotQuadrantId, ScatterPlotZoomBounds> = {
            topLeft: { x: [xMin, originX], y: [originY, yMax] },
            topRight: { x: [originX, xMax], y: [originY, yMax] },
            bottomLeft: { x: [xMin, originX], y: [yMin, originY] },
            bottomRight: { x: [originX, xMax], y: [yMin, originY] },
        }

        return bounds
    }, [enableQuadrantZoom, isZoomable, fullXScale, fullYScale, resolvedOrigin])

    const toggleQuadrant = useCallback(
        (quadrant: ScatterPlotQuadrantId, event: MouseEvent<any> | KeyboardEvent<any>) => {
            if (!quadrants) return

            const bounds = quadrants[quadrant]
            const isSame = zoomBounds !== null && boundsEqual(zoomBounds, bounds)
            const nextBounds = isSame ? null : bounds
            const nextQuadrant = isSame ? null : quadrant

            onQuadrantClick?.(nextQuadrant, nextBounds, event)

            if (!isControlled) {
                setInternalZoomBounds(nextBounds)
            }
        },
        [quadrants, zoomBounds, isControlled, onQuadrantClick]
    )

    const effectiveXScaleSpec = useMemo(() => {
        if (!zoomBounds || !isZoomable) return xScaleSpec
        return {
            ...xScaleSpec,
            min: zoomBounds.x[0],
            max: zoomBounds.x[1],
            nice: false,
        } as ScaleSpec
    }, [xScaleSpec, zoomBounds, isZoomable])

    const effectiveYScaleSpec = useMemo(() => {
        if (!zoomBounds || !isZoomable) return yScaleSpec
        return {
            ...yScaleSpec,
            min: zoomBounds.y[0],
            max: zoomBounds.y[1],
            nice: false,
        } as ScaleSpec
    }, [yScaleSpec, zoomBounds, isZoomable])

    return {
        zoomBounds,
        quadrants,
        isZoomable,
        toggleQuadrant,
        effectiveXScaleSpec,
        effectiveYScaleSpec,
        origin: resolvedOrigin,
    }
}

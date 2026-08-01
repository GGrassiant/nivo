import {
    createElement,
    useCallback,
    useMemo,
    useRef,
    useState,
    MouseEvent,
    KeyboardEvent,
} from 'react'
import { getDistance, getRelativeCursor } from '@nivo/core'
import { AnyScale, ScaleLinear, ScaleLog, ScaleSymlog } from '@nivo/scales'
import { useTooltip } from '@nivo/tooltip'
import { useVoronoiMesh } from '@nivo/voronoi'
import {
    ScatterPlotCommonProps,
    ScatterPlotDatum,
    ScatterPlotNodeData,
    ScatterPlotQuadrantId,
    ScatterPlotZoomBounds,
} from './types'

// forgiving margin (px) added to a node's rendered radius when deciding whether the cursor
// is "on" the node (mesh-like behavior) vs. "on background" (quadrant-zoom behavior).
const HIT_PADDING = 4

const QUADRANT_IDS: readonly ScatterPlotQuadrantId[] = [
    'topLeft',
    'topRight',
    'bottomLeft',
    'bottomRight',
]

// only rendered when `useQuadrantZoom` has already confirmed both scales are reversible
// (linear/log/symlog), so `.invert()` is guaranteed to exist at runtime even though `AnyScale`
// also covers non-invertible ordinal scale types.
type InvertibleScale = ScaleLinear<number> | ScaleLog | ScaleSymlog

const boundsEqual = (a: ScatterPlotZoomBounds, b: ScatterPlotZoomBounds) =>
    a.x[0] === b.x[0] && a.x[1] === b.x[1] && a.y[0] === b.y[0] && a.y[1] === b.y[1]

type QuadrantHit<RawDatum extends ScatterPlotDatum> =
    | { type: 'node'; node: ScatterPlotNodeData<RawDatum> }
    | { type: 'quadrant'; quadrant: ScatterPlotQuadrantId }
    | null

interface QuadrantZoomMeshProps<RawDatum extends ScatterPlotDatum> {
    nodes: ScatterPlotNodeData<RawDatum>[]
    width: number
    height: number
    xScale: AnyScale
    yScale: AnyScale
    // always the *resolved* origin (see `useQuadrantZoom`'s `resolvedOrigin`), never undefined
    origin: { x: number; y: number }
    quadrants: Record<ScatterPlotQuadrantId, ScatterPlotZoomBounds>
    zoomBounds: ScatterPlotZoomBounds | null
    onToggleQuadrant: (
        quadrant: ScatterPlotQuadrantId,
        event: MouseEvent<any> | KeyboardEvent<any>
    ) => void
    onMouseEnter?: ScatterPlotCommonProps<RawDatum>['onMouseEnter']
    onMouseMove?: ScatterPlotCommonProps<RawDatum>['onMouseMove']
    onMouseLeave?: ScatterPlotCommonProps<RawDatum>['onMouseLeave']
    onMouseDown?: ScatterPlotCommonProps<RawDatum>['onMouseDown']
    onMouseUp?: ScatterPlotCommonProps<RawDatum>['onMouseUp']
    onClick?: ScatterPlotCommonProps<RawDatum>['onClick']
    onDoubleClick?: ScatterPlotCommonProps<RawDatum>['onDoubleClick']
    tooltip: ScatterPlotCommonProps<RawDatum>['tooltip']
    debug: boolean
}

export const QuadrantZoomMesh = <RawDatum extends ScatterPlotDatum>({
    nodes,
    width,
    height,
    xScale,
    yScale,
    origin,
    quadrants,
    zoomBounds,
    onToggleQuadrant,
    onMouseEnter,
    onMouseMove,
    onMouseLeave,
    onMouseDown,
    onMouseUp,
    onClick,
    onDoubleClick,
    tooltip,
    debug,
}: QuadrantZoomMeshProps<RawDatum>) => {
    const rectRef = useRef<SVGRectElement | null>(null)
    const [currentNode, setCurrentNode] = useState<ScatterPlotNodeData<RawDatum> | null>(null)
    const [hoveredQuadrant, setHoveredQuadrant] = useState<ScatterPlotQuadrantId | null>(null)

    const { delaunay } = useVoronoiMesh({ points: nodes, width, height, debug })
    const { showTooltipFromEvent, hideTooltip } = useTooltip()

    const hitTest = useCallback(
        (event: MouseEvent<SVGRectElement>): QuadrantHit<RawDatum> => {
            const [x, y] = getRelativeCursor(rectRef.current!, event)

            if (nodes.length > 0) {
                const index = delaunay.find(x, y)
                const node = nodes[index]
                if (node && getDistance(x, y, node.x, node.y) <= node.size / 2 + HIT_PADDING) {
                    return { type: 'node', node }
                }
            }

            const invertibleXScale = xScale as InvertibleScale
            const invertibleYScale = yScale as InvertibleScale
            const dataX = invertibleXScale.invert(x)
            const dataY = invertibleYScale.invert(y)

            const quadrant: ScatterPlotQuadrantId =
                dataY >= origin.y
                    ? dataX >= origin.x
                        ? 'topRight'
                        : 'topLeft'
                    : dataX >= origin.x
                      ? 'bottomRight'
                      : 'bottomLeft'

            return { type: 'quadrant', quadrant }
        },
        [nodes, delaunay, xScale, yScale, origin.x, origin.y]
    )

    const handleMouseHover = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            const hit = hitTest(event)

            if (hit?.type === 'node') {
                setHoveredQuadrant(null)
                showTooltipFromEvent(createElement(tooltip, { node: hit.node }), event)
                if (currentNode && currentNode.id !== hit.node.id) {
                    onMouseLeave?.(currentNode, event)
                    onMouseEnter?.(hit.node, event)
                }
                if (!currentNode) {
                    onMouseEnter?.(hit.node, event)
                }
                onMouseMove?.(hit.node, event)
                setCurrentNode(hit.node)
            } else {
                hideTooltip()
                if (currentNode) onMouseLeave?.(currentNode, event)
                setCurrentNode(null)
                setHoveredQuadrant(hit?.type === 'quadrant' ? hit.quadrant : null)
            }
        },
        [
            hitTest,
            currentNode,
            tooltip,
            showTooltipFromEvent,
            hideTooltip,
            onMouseEnter,
            onMouseMove,
            onMouseLeave,
        ]
    )

    const handleMouseLeave = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            hideTooltip()
            if (currentNode) onMouseLeave?.(currentNode, event)
            setCurrentNode(null)
            setHoveredQuadrant(null)
        },
        [hideTooltip, currentNode, onMouseLeave]
    )

    const handleMouseDown = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            if (!onMouseDown) return
            const hit = hitTest(event)
            if (hit?.type === 'node') onMouseDown(hit.node, event)
        },
        [hitTest, onMouseDown]
    )

    const handleMouseUp = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            if (!onMouseUp) return
            const hit = hitTest(event)
            if (hit?.type === 'node') onMouseUp(hit.node, event)
        },
        [hitTest, onMouseUp]
    )

    const handleClick = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            const hit = hitTest(event)
            if (hit?.type === 'node') {
                onClick?.(hit.node, event)
            } else if (hit?.type === 'quadrant') {
                onToggleQuadrant(hit.quadrant, event)
            }
        },
        [hitTest, onClick, onToggleQuadrant]
    )

    const handleDoubleClick = useCallback(
        (event: MouseEvent<SVGRectElement>) => {
            if (!onDoubleClick) return
            const hit = hitTest(event)
            if (hit?.type === 'node') onDoubleClick(hit.node, event)
        },
        [hitTest, onDoubleClick]
    )

    const cursor = hoveredQuadrant === null ? 'auto' : zoomBounds ? 'zoom-out' : 'zoom-in'

    // keyboard focus zones are a fixed 2x2 grid of the plot area, independent of the current
    // zoom state - deriving them from the data-space origin instead would collapse some zones
    // to zero size once already zoomed into a quadrant (the origin sits exactly at a domain
    // edge in that case), which would make them unreachable via keyboard.
    const keyboardZones = useMemo(
        () => ({
            topLeft: { x: 0, y: 0, width: width / 2, height: height / 2 },
            topRight: { x: width / 2, y: 0, width: width / 2, height: height / 2 },
            bottomLeft: { x: 0, y: height / 2, width: width / 2, height: height / 2 },
            bottomRight: { x: width / 2, y: height / 2, width: width / 2, height: height / 2 },
        }),
        [width, height]
    )

    return (
        <g>
            <rect
                ref={rectRef}
                data-testid="scatterplot.quadrant-mesh"
                width={width}
                height={height}
                fill="red"
                opacity={0}
                style={{ cursor }}
                onMouseEnter={handleMouseHover}
                onMouseMove={handleMouseHover}
                onMouseLeave={handleMouseLeave}
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onClick={handleClick}
                onDoubleClick={handleDoubleClick}
            />
            {QUADRANT_IDS.map(id => {
                const zone = keyboardZones[id]
                const isActive = zoomBounds !== null && boundsEqual(zoomBounds, quadrants[id])

                return (
                    <rect
                        key={id}
                        data-testid={`scatterplot.quadrant.${id}`}
                        x={zone.x}
                        y={zone.y}
                        width={zone.width}
                        height={zone.height}
                        fill="transparent"
                        tabIndex={0}
                        role="button"
                        aria-label={`Zoom ${isActive ? 'out of' : 'into'} ${id} quadrant`}
                        aria-pressed={isActive}
                        style={{ pointerEvents: 'none' }}
                        onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                onToggleQuadrant(id, event)
                            }
                        }}
                    />
                )
            })}
        </g>
    )
}

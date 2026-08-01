import { ResponsiveProps } from '@nivo/core'
import {
    ScatterPlot,
    ResponsiveScatterPlot,
    ScatterPlotDatum,
    ScatterPlotSvgProps,
} from '@nivo/scatterplot'
import { testChartResponsiveness } from '../../helpers/responsive'

const singlePointData = [{ id: 'serie', data: [{ x: 5, y: 5 }] }]
const noPointsData = [{ id: 'serie', data: [] }]

const defaultResponsiveProps: ResponsiveProps<ScatterPlotSvgProps<ScatterPlotDatum>> = {
    data: singlePointData,
    xScale: { type: 'linear', min: -10, max: 10 },
    yScale: { type: 'linear', min: -10, max: 10 },
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
    animate: false,
    role: 'chart',
}

const defaultProps: ScatterPlotSvgProps<ScatterPlotDatum> = {
    ...defaultResponsiveProps,
    width: 400,
    height: 400,
}

describe('ScatterPlot', () => {
    it('should render a scatterplot', () => {
        cy.mount(<ScatterPlot {...defaultProps} />, { strict: true })
    })

    testChartResponsiveness(defaults => (
        <ResponsiveScatterPlot
            {...defaultResponsiveProps}
            defaultWidth={defaults?.[0]}
            defaultHeight={defaults?.[1]}
        />
    ))

    describe('quadrant zoom', () => {
        it('does not render the quadrant mesh by default', () => {
            cy.mount(<ScatterPlot {...defaultProps} />)
            cy.get('[data-testid="scatterplot.quadrant-mesh"]').should('not.exist')
        })

        it('renders the quadrant mesh when enabled', () => {
            cy.mount(<ScatterPlot {...defaultProps} enableQuadrantZoom />)
            cy.get('[data-testid="scatterplot.quadrant-mesh"]').should('exist')
        })

        it('does not render the quadrant mesh when isInteractive is false', () => {
            cy.mount(<ScatterPlot {...defaultProps} enableQuadrantZoom isInteractive={false} />)
            cy.get('[data-testid="scatterplot.quadrant-mesh"]').should('not.exist')
        })

        it('zooms in on a quadrant background click, and back out on a second click', () => {
            cy.mount(<ScatterPlot {...defaultProps} data={noPointsData} enableQuadrantZoom />)

            cy.get('[data-testid="scatterplot.quadrant.topRight"]').should(
                'have.attr',
                'aria-pressed',
                'false'
            )

            // domain is [-10, 10] on both axes over a 400x400 plot with zero margin, so
            // pixel (350, 50) falls in data space around (7.5, 7.5) - the top-right quadrant.
            cy.get('[data-testid="scatterplot.quadrant-mesh"]').click(350, 50)

            cy.get('[data-testid="scatterplot.quadrant.topRight"]').should(
                'have.attr',
                'aria-pressed',
                'true'
            )

            cy.get('[data-testid="scatterplot.quadrant-mesh"]').click(350, 50)

            cy.get('[data-testid="scatterplot.quadrant.topRight"]').should(
                'have.attr',
                'aria-pressed',
                'false'
            )
        })

        it('shows a zoom-in / zoom-out cursor while hovering the mesh', () => {
            cy.mount(<ScatterPlot {...defaultProps} data={noPointsData} enableQuadrantZoom />)

            cy.get('[data-testid="scatterplot.quadrant-mesh"]')
                .trigger('mousemove', 350, 50)
                .should('have.css', 'cursor', 'zoom-in')
                .click(350, 50)
                .trigger('mousemove', 350, 50)
                .should('have.css', 'cursor', 'zoom-out')
        })

        it('fires onClick (not onQuadrantClick) when clicking on/near a node', () => {
            cy.mount(
                <ScatterPlot
                    {...defaultProps}
                    enableQuadrantZoom
                    onClick={cy.stub().as('onClick')}
                    onQuadrantClick={cy.stub().as('onQuadrantClick')}
                />
            )

            // the single data point (5, 5) sits at pixel (300, 100) for this domain/size.
            cy.get('[data-testid="scatterplot.quadrant-mesh"]').click(300, 100)

            cy.get('@onClick').should('have.been.called')
            cy.get('@onQuadrantClick').should('not.have.been.called')
        })

        it('fires onQuadrantClick with the clicked quadrant and its bounds', () => {
            cy.mount(
                <ScatterPlot
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            cy.get('[data-testid="scatterplot.quadrant-mesh"]').click(350, 50)

            cy.get('@handler').should(
                'have.been.calledWithMatch',
                'topRight',
                Cypress.sinon.match({ x: [0, 10], y: [0, 10] })
            )
        })

        it('controlled mode: zoomBounds prop drives the chart, not internal state', () => {
            cy.mount(
                <ScatterPlot
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    zoomBounds={null}
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            cy.get('[data-testid="scatterplot.quadrant-mesh"]').click(350, 50)

            cy.get('@handler').should('have.been.calledWithMatch', 'topRight')
            // still showing the un-zoomed cursor/state, since the fixed `zoomBounds={null}`
            // prop - not internal state - is what drives the chart in controlled mode.
            cy.get('[data-testid="scatterplot.quadrant.topRight"]').should(
                'have.attr',
                'aria-pressed',
                'false'
            )
        })

        it('supports keyboard activation via Enter and Space', () => {
            cy.mount(
                <ScatterPlot
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            // these elements are intentionally `pointer-events: none` (they must not interfere
            // with the mesh's own mouse hit-testing), so `force: true` is required here to bypass
            // Cypress's actionability check - keyboard interaction doesn't need pointer events.
            cy.findByTestId('scatterplot.quadrant.topRight').focus()
            cy.focused().trigger('keydown', { key: 'Enter', force: true })
            cy.get('@handler').should('have.been.calledWithMatch', 'topRight')

            cy.findByTestId('scatterplot.quadrant.topRight').focus()
            cy.focused().trigger('keydown', { key: ' ', force: true })
            cy.get('@handler').should('have.been.calledTwice')
        })
    })
})

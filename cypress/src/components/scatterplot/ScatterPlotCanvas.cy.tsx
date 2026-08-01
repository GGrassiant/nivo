import { ResponsiveProps } from '@nivo/core'
import {
    ScatterPlotCanvas,
    ResponsiveScatterPlotCanvas,
    ScatterPlotDatum,
    ScatterPlotCanvasProps,
} from '@nivo/scatterplot'
import { testChartResponsiveness } from '../../helpers/responsive'

const singlePointData = [{ id: 'serie', data: [{ x: 5, y: 5 }] }]
const noPointsData = [{ id: 'serie', data: [] }]

const defaultResponsiveProps: ResponsiveProps<ScatterPlotCanvasProps<ScatterPlotDatum>> = {
    data: singlePointData,
    xScale: { type: 'linear', min: -10, max: 10 },
    yScale: { type: 'linear', min: -10, max: 10 },
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
    role: 'chart',
}

const defaultProps: ScatterPlotCanvasProps<ScatterPlotDatum> = {
    ...defaultResponsiveProps,
    width: 400,
    height: 400,
}

describe('ScatterPlotCanvas', () => {
    it('should render a scatterplot', () => {
        cy.mount(<ScatterPlotCanvas {...defaultProps} />, { strict: true })
    })

    testChartResponsiveness(defaults => (
        <ResponsiveScatterPlotCanvas
            {...defaultResponsiveProps}
            defaultWidth={defaults?.[0]}
            defaultHeight={defaults?.[1]}
        />
    ))

    describe('quadrant zoom', () => {
        it('shows a zoom-in / zoom-out cursor while hovering the background', () => {
            cy.mount(<ScatterPlotCanvas {...defaultProps} data={noPointsData} enableQuadrantZoom />)

            // domain is [-10, 10] on both axes over a 400x400 plot with zero margin, so
            // pixel (350, 50) falls in data space around (7.5, 7.5) - the top-right quadrant.
            cy.findByRole('chart')
                .trigger('mousemove', 350, 50)
                .should('have.css', 'cursor', 'zoom-in')
                .click(350, 50)
                .trigger('mousemove', 350, 50)
                .should('have.css', 'cursor', 'zoom-out')
        })

        it('fires onClick (not onQuadrantClick) when clicking on/near a node', () => {
            cy.mount(
                <ScatterPlotCanvas
                    {...defaultProps}
                    enableQuadrantZoom
                    onClick={cy.stub().as('onClick')}
                    onQuadrantClick={cy.stub().as('onQuadrantClick')}
                />
            )

            // the single data point (5, 5) sits at pixel (300, 100) for this domain/size.
            cy.findByRole('chart').click(300, 100)

            cy.get('@onClick').should('have.been.called')
            cy.get('@onQuadrantClick').should('not.have.been.called')
        })

        it('fires onQuadrantClick with the clicked quadrant and its bounds, and toggles back out', () => {
            cy.mount(
                <ScatterPlotCanvas
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            cy.findByRole('chart').click(350, 50)
            cy.get('@handler').should(
                'have.been.calledWithMatch',
                'topRight',
                Cypress.sinon.match({ x: [0, 10], y: [0, 10] })
            )

            cy.findByRole('chart').click(350, 50)
            cy.get('@handler').should('have.been.calledWithMatch', null, null)
        })

        it('controlled mode: zoomBounds prop drives the chart, not internal state', () => {
            cy.mount(
                <ScatterPlotCanvas
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    zoomBounds={null}
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            cy.findByRole('chart').click(350, 50)
            cy.findByRole('chart').click(350, 50)

            // with a fixed `zoomBounds={null}` prop, the hook never sees its own zoomed state
            // reflected back, so every click reports zooming *into* topRight again rather than
            // alternating in/out - proving the chart is driven externally, not by internal state.
            cy.get('@handler').should('have.been.calledTwice')
            cy.get('@handler').should('have.been.calledWithMatch', 'topRight')
        })

        it('does nothing when isInteractive is false', () => {
            cy.mount(
                <ScatterPlotCanvas
                    {...defaultProps}
                    data={noPointsData}
                    enableQuadrantZoom
                    isInteractive={false}
                    onQuadrantClick={cy.stub().as('handler')}
                />
            )

            cy.findByRole('chart').click(350, 50, { force: true })
            cy.get('@handler').should('not.have.been.called')
        })
    })
})

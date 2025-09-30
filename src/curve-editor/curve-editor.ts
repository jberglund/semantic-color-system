import { CHROMA_CURVE, DEFAULT_STEPS, LIGHTNESS_CURVE } from './curve-config';
import { type AllPoints, type Point, sampleCurveAtSteps } from './curve-math';

// Configuration constants
const DEFAULTS = {
  CHART_WIDTH: 400,
  CHART_HEIGHT: 300,
  PADDING: 24,
  HANDLE_SIZE: 12,
  GRID_DIVISIONS: 19,
} as const;

const styles = /*css*/ `
  :host {
    display: block;
    width: 100%;
    max-width: 32rem;
    font-family: inherit;
    --stroke-color: #ccc; 
    --curve-path-color: #007acc;
    --text-fill: #333;
    --handle-fill: #fff;
    --handle-stroke: #007acc;
    --control-line-stroke: #ccc;
  }
  .chart-svg{
    overflow: visible;
  }

  .grid-line, .axis-line {
    stroke: var(--stroke-color);
    stroke-width: 1;
  }

  .axis-label {
    font-size: 0.875rem;
    fill: var(--text-fill);
    text-anchor: middle;
  }

  .curve-path {
    stroke: var(--curve-path-color);
    stroke-width: 2;
    fill: none;
  }

  .initial-curve-path {
    stroke: var(--stroke-color);
    stroke-width: 1;
    stroke-dasharray: 4 4;
    fill: none;
    opacity: 0.8;
  }

  .control-handle, .endpoint-handle {
    fill: var(--handle-fill);
    stroke: var(--handle-stroke);
    stroke-width: 2;
    cursor: grab;
    transform-box: fill-box;
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.2));
  }

  .control-handle:hover, .endpoint-handle:hover {
    fill: var(--ok-color-background-interactive-hover);
    stroke: var(--ok-color-border-interactive-hover);
  }

  .control-handle:active, .endpoint-handle:active {
    fill: var(--ok-color-background-interactive-active);
    stroke: var(--ok-color-border-interactive-active);
  }

  .control-handle:active {
    cursor: grabbing;
  }

  .data-point {
    fill: black;
    stroke: white;
    stroke-width: 2px;
    pointer-events: none;
  }

  .control-line {
    stroke: var(--control-line-stroke, #ccc);
    stroke-width: 1;
    pointer-events: none;
  }

  .step-value-text {
    font-size: 0.75rem;
    fill: var(--text-fill);
    font-weight: 600;
    text-anchor: middle;
    pointer-events: none;
  }
`;

export class CurveEditor extends HTMLElement {
  private shadow: ShadowRoot;
  private chartSvg!: SVGSVGElement;
  private curvePath!: SVGPathElement;
  private dataPointsGroup!: SVGGElement;
  private dataPointElements: SVGCircleElement[] = [];
  private firstStepText!: SVGTextElement;
  private lastStepText!: SVGTextElement;

  // Grouped UI elements

  private handles = {
    start: this.createSVGElement('circle', { r: DEFAULTS.HANDLE_SIZE }, ['endpoint-handle']),
    end: this.createSVGElement('circle', { r: DEFAULTS.HANDLE_SIZE }, ['endpoint-handle']),
    control1: this.createSVGElement('circle', { r: DEFAULTS.HANDLE_SIZE }, ['control-handle']),
    control2: this.createSVGElement('circle', { r: DEFAULTS.HANDLE_SIZE }, ['control-handle']),
  };

  private controlLines = {
    line1: this.createSVGElement('line', {}, ['control-line']),
    line2: this.createSVGElement('line', {}, ['control-line']),
  };

  // Grouped curve points
  private points: AllPoints = {
    start: { x: 0, y: 1 },
    end: { x: 1, y: 0 },
    control1: { x: 0.25, y: 0.75 },
    control2: { x: 0.75, y: 0.25 },
  };

  // Configuration from attributes
  private variablePrefix!: string;
  private axisLabel!: string;
  private min!: number;
  private max!: number;
  private type?: 'lightness' | 'chroma';
  private targetSelector!: string;

  // Chart dimensions
  private readonly chartWidth = DEFAULTS.CHART_WIDTH;
  private readonly chartHeight = DEFAULTS.CHART_HEIGHT;
  private readonly padding = DEFAULTS.PADDING;

  // Drag state
  private isDragging = false;
  private dragTarget: 'start' | 'end' | 'control1' | 'control2' | null = null;

  private abortController = new AbortController();
  private boundMouseMove = this.onMouseMove.bind(this);
  private boundMouseUp = this.onMouseUp.bind(this);

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });

    this.parseAttributes();

    this.setupShadowDom();
    this.setupEventListeners();
  }

  private parseAttributes(): void {
    // Parse type first to determine if we should use predefined curves
    const typeAttr = this.getAttribute('type');
    this.type = typeAttr === 'lightness' || typeAttr === 'chroma' ? typeAttr : undefined;

    // Parse basic configuration
    this.variablePrefix = this.getAttribute('variable-prefix') || '--curve';
    this.axisLabel = this.getAttribute('axis-label') || 'Value';
    this.min = this.getFloatAttribute('min') || 0;
    this.max = this.getFloatAttribute('max') || 1;
    this.targetSelector = this.getAttribute('target') || ':root';

    // Set points based on type or parse from attributes
    if (this.type) {
      this.initializeFromPredefinedCurve();
    } else {
      this.initializeFromAttributes();
    }
  }

  private initializeFromPredefinedCurve(): void {
    const curve = this.type === 'lightness' ? LIGHTNESS_CURVE : CHROMA_CURVE;

    this.points.start.y = curve.start.y;
    this.points.end.y = curve.end.y;
    this.points.control1 = { x: curve.control1.x, y: curve.control1.y };
    this.points.control2 = { x: curve.control2.x, y: curve.control2.y };
  }

  private initializeFromAttributes(): void {
    this.points.start.y = this.getFloatAttribute('start') || 1;
    this.points.end.y = this.getFloatAttribute('end') || 0;

    // Parse control points
    const c1Attr = this.getAttribute('c1') || '0.25,0.75';
    const c2Attr = this.getAttribute('c2') || '0.75,0.25';

    const [c1x = 0.25, c1y = 0.75] = c1Attr.split(',').map((s) => Number.parseFloat(s.trim()));
    const [c2x = 0.75, c2y = 0.25] = c2Attr.split(',').map((s) => Number.parseFloat(s.trim()));

    this.points.control1 = { x: c1x, y: c1y };
    this.points.control2 = { x: c2x, y: c2y };
  }
  private getFloatAttribute(name: string): number | undefined {
    const value = this.getAttribute(name);
    return value ? Number.parseFloat(value) : undefined;
  }

  private createSVGElement<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number> = {},
    classes: string[] = [],
  ): SVGElementTagNameMap[K] {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => {
      el.setAttribute(key, String(value));
    });
    classes.forEach((cls) => {
      el.classList.add(cls);
    });
    return el;
  }

  private setupShadowDom(): void {
    const styleSheet = new CSSStyleSheet();
    styleSheet.replaceSync(styles);
    this.shadow.adoptedStyleSheets = [styleSheet];

    this.chartSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.chartSvg.classList.add('chart-svg');
    this.chartSvg.setAttribute('viewBox', `0 0 ${this.chartWidth} ${this.chartHeight}`);

    this.renderStaticElements();
    this.renderCurve();
    this.renderControlLines();
    this.renderDataPoints();
    this.renderHandles();
    this.renderStepValueTexts();

    this.shadow.appendChild(this.chartSvg);
  }

  private setupEventListeners(): void {
    // Use AbortController for cleaner cleanup
    const { signal } = this.abortController;
    document.addEventListener('mousemove', this.boundMouseMove, { signal });
    document.addEventListener('mouseup', this.boundMouseUp, { signal });
  }

  private renderStaticElements(): void {
    // Grid lines
    const gridGroup = this.createSVGElement('g');

    // Vertical grid lines
    for (let i = 0; i <= DEFAULTS.GRID_DIVISIONS; i++) {
      const x = this.padding + (i * (this.chartWidth - 2 * this.padding)) / DEFAULTS.GRID_DIVISIONS;
      const line = this.createSVGElement(
        'line',
        {
          x1: x,
          y1: this.padding,
          x2: x,
          y2: this.chartHeight - this.padding,
        },
        ['grid-line'],
      );
      gridGroup.appendChild(line);
    }

    // Horizontal grid lines
    for (let i = 0; i <= DEFAULTS.GRID_DIVISIONS; i++) {
      const y =
        this.padding + (i * (this.chartHeight - 2 * this.padding)) / DEFAULTS.GRID_DIVISIONS;
      const line = this.createSVGElement(
        'line',
        {
          x1: this.padding,
          y1: y,
          x2: this.chartWidth - this.padding,
          y2: y,
        },
        ['grid-line'],
      );
      gridGroup.appendChild(line);
    }

    // Axes
    const axisGroup = this.createSVGElement('g');

    // Y axis
    const yAxis = this.createSVGElement(
      'line',
      {
        x1: this.padding,
        y1: this.padding,
        x2: this.padding,
        y2: this.chartHeight - this.padding,
      },
      ['axis-line'],
    );
    axisGroup.appendChild(yAxis);

    // X axis
    const xAxis = this.createSVGElement(
      'line',
      {
        x1: this.padding,
        y1: this.chartHeight - this.padding,
        x2: this.chartWidth - this.padding,
        y2: this.chartHeight - this.padding,
      },
      ['axis-line'],
    );
    axisGroup.appendChild(xAxis);

    // Y axis label
    const yLabel = this.createSVGElement(
      'text',
      {
        x: '20',
        y: this.chartHeight / 2,
        transform: `rotate(-90 20 ${this.chartHeight / 2})`,
      },
      ['axis-label'],
    );
    yLabel.textContent = this.axisLabel;
    axisGroup.appendChild(yLabel);

    // Initial curve as reference
    const initialCurvePath = this.createSVGElement('path', {}, ['initial-curve-path']);
    const initialStart = this.normalizedToPixel(this.points.start);
    const initialEnd = this.normalizedToPixel(this.points.end);
    const initialCp1 = this.normalizedToPixel(this.points.control1);
    const initialCp2 = this.normalizedToPixel(this.points.control2);

    const initialPath = `M ${initialStart.x} ${initialStart.y} C ${initialCp1.x} ${initialCp1.y}, ${initialCp2.x} ${initialCp2.y}, ${initialEnd.x} ${initialEnd.y}`;
    initialCurvePath.setAttribute('d', initialPath);

    this.chartSvg.appendChild(gridGroup);
    this.chartSvg.appendChild(axisGroup);
    this.chartSvg.appendChild(initialCurvePath);
  }

  private renderCurve(): void {
    this.curvePath = this.createSVGElement('path', {}, ['curve-path']);
    this.updateCurvePath();
    this.chartSvg.appendChild(this.curvePath);
  }

  private renderControlLines(): void {
    // Line from start to control point 1
    this.controlLines.line1 = this.createSVGElement('line', {}, ['control-line']);
    this.chartSvg.appendChild(this.controlLines.line1);

    // Line from end to control point 2
    this.controlLines.line2 = this.createSVGElement('line', {}, ['control-line']);
    this.chartSvg.appendChild(this.controlLines.line2);

    this.updateControlLines();
  }

  private renderHandles(): void {
    this.handles.start.addEventListener('mousedown', (e: MouseEvent) => this.startDrag('start', e));
    this.handles.end.addEventListener('mousedown', (e: MouseEvent) => this.startDrag('end', e));
    this.handles.control1.addEventListener('mousedown', (e: MouseEvent) =>
      this.startDrag('control1', e),
    );

    this.handles.control2.addEventListener('mousedown', (e: MouseEvent) =>
      this.startDrag('control2', e),
    );

    this.chartSvg.appendChild(this.handles.start);
    this.chartSvg.appendChild(this.handles.end);
    this.chartSvg.appendChild(this.handles.control1);
    this.chartSvg.appendChild(this.handles.control2);

    this.updateHandlePositions();
  }

  private renderStepValueTexts(): void {
    this.firstStepText = this.createSVGElement(
      'text',
      {
        x: this.padding + 5,
        y: this.chartHeight,
      },
      ['step-value-text'],
    );
    this.chartSvg.appendChild(this.firstStepText);

    // Last step value text
    this.lastStepText = this.createSVGElement(
      'text',
      {
        x: this.chartWidth - this.padding - 5,
        y: this.chartHeight,
      },
      ['step-value-text'],
    );
    this.chartSvg.appendChild(this.lastStepText);

    this.updateStepValueTexts();
  }

  private renderDataPoints(): void {
    this.dataPointsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');

    // Create data point elements for each step
    for (let i = 0; i < DEFAULT_STEPS.length; i++) {
      const circle = this.createSVGElement(
        'circle',
        {
          r: '5',
        },
        ['data-point'],
      );

      this.dataPointElements.push(circle);
      this.dataPointsGroup.appendChild(circle);
    }

    this.chartSvg.appendChild(this.dataPointsGroup);
    this.updateDataPoints();
  }

  private updateCurvePath(): void {
    const start = this.normalizedToPixel(this.points.start);
    const end = this.normalizedToPixel(this.points.end);
    const cp1 = this.normalizedToPixel(this.points.control1);
    const cp2 = this.normalizedToPixel(this.points.control2);

    const path = `M ${start.x} ${start.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${end.x} ${end.y}`;
    this.curvePath.setAttribute('d', path);
  }

  private updateHandlePositions(): void {
    const start = this.normalizedToPixel(this.points.start);
    const end = this.normalizedToPixel(this.points.end);
    const cp1 = this.normalizedToPixel(this.points.control1);
    const cp2 = this.normalizedToPixel(this.points.control2);

    this.handles.start.setAttribute('cx', String(start.x));
    this.handles.start.setAttribute('cy', String(start.y));

    this.handles.end.setAttribute('cx', String(end.x));
    this.handles.end.setAttribute('cy', String(end.y));

    this.handles.control1.setAttribute('cx', String(cp1.x));
    this.handles.control1.setAttribute('cy', String(cp1.y));

    this.handles.control2.setAttribute('cx', String(cp2.x));
    this.handles.control2.setAttribute('cy', String(cp2.y));
  }

  private updateControlLines(): void {
    const start = this.normalizedToPixel(this.points.start);
    const end = this.normalizedToPixel(this.points.end);
    const cp1 = this.normalizedToPixel(this.points.control1);
    const cp2 = this.normalizedToPixel(this.points.control2);

    // Line from start to control point 1
    this.controlLines.line1.setAttribute('x1', String(start.x));
    this.controlLines.line1.setAttribute('y1', String(start.y));
    this.controlLines.line1.setAttribute('x2', String(cp1.x));
    this.controlLines.line1.setAttribute('y2', String(cp1.y));

    // Line from end to control point 2
    this.controlLines.line2.setAttribute('x1', String(end.x));
    this.controlLines.line2.setAttribute('y1', String(end.y));
    this.controlLines.line2.setAttribute('x2', String(cp2.x));
    this.controlLines.line2.setAttribute('y2', String(cp2.y));
  }

  private updateDataPoints(): void {
    // Sample the curve at DEFAULT_STEPS
    const values = sampleCurveAtSteps(
      {
        start: this.points.start,
        control1: this.points.control1,
        control2: this.points.control2,
        end: this.points.end,
      },
      [...DEFAULT_STEPS],
    );

    // Update existing data point positions
    DEFAULT_STEPS.forEach((step, index) => {
      const value = values[step];
      if (value === undefined) return;

      const normalizedX = step / Math.max(...DEFAULT_STEPS);
      const pixel = this.normalizedToPixel({ x: normalizedX, y: value });

      const element = this.dataPointElements[index];
      if (element) {
        element.setAttribute('cx', String(pixel.x));
        element.setAttribute('cy', String(pixel.y));
      }
    });
  }
  get currentCurve(): AllPoints {
    return {
      start: this.points.start,
      control1: this.points.control1,
      control2: this.points.control2,
      end: this.points.end,
    };
  }

  private updateStepValueTexts(): void {
    const values = sampleCurveAtSteps(this.currentCurve, [...DEFAULT_STEPS]);

    const firstValue = values[0];
    const lastValue = values[950];

    this.firstStepText.textContent = `${firstValue?.toFixed(3) || 'N/A'}`;
    this.lastStepText.textContent = `${lastValue?.toFixed(3) || 'N/A'}`;
  }

  private getTargetElement(): HTMLElement | null {
    if (this.targetSelector === ':root') {
      return document.documentElement;
    }
    
    // Use closest() to find the target element
    const targetElement = this.closest(this.targetSelector);
    
    // Fallback to :root if no element found
    return targetElement || document.documentElement;
  }

  private updateCssVariables(): void {
    const values = sampleCurveAtSteps(this.currentCurve, [...DEFAULT_STEPS]);
    const targetElement = this.getTargetElement();

    for (const [step, value] of Object.entries(values)) {
      const propertyName = `${this.variablePrefix}-${step}`;
      targetElement.style.setProperty(propertyName, value.toFixed(3));
    }

    // Update the visual step value texts
    this.updateStepValueTexts();
  }

  private getPixelPoints() {
    return {
      start: this.normalizedToPixel(this.points.start),
      end: this.normalizedToPixel(this.points.end),
      cp1: this.normalizedToPixel(this.points.control1),
      cp2: this.normalizedToPixel(this.points.control2),
    };
  }

  private setLinePoints(line: SVGLineElement, start: Point, end: Point): void {
    line.setAttribute('x1', String(start.x));
    line.setAttribute('y1', String(start.y));
    line.setAttribute('x2', String(end.x));
    line.setAttribute('y2', String(end.y));
  }

  private render(): void {
    const points = this.getPixelPoints();

    // Update curve
    const { start, end, cp1, cp2 } = points;
    this.curvePath.setAttribute(
      'd',
      `M ${start.x} ${start.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${end.x} ${end.y}`,
    );

    // Update handles - use array for less repetition
    [
      [this.handles.start, start] as const,
      [this.handles.end, end] as const,
      [this.handles.control1, cp1] as const,
      [this.handles.control2, cp2] as const,
    ].forEach(([handle, point]) => {
      handle.setAttribute('cx', String(point.x));
      handle.setAttribute('cy', String(point.y));
    });

    // Update control lines
    if (this.controlLines.line1) this.setLinePoints(this.controlLines.line1, start, cp1);
    if (this.controlLines.line2) this.setLinePoints(this.controlLines.line2, end, cp2);

    this.updateDataPoints();
    this.updateCssVariables();
  }

  // Coordinate transformations
  private normalizedToPixel(point: Point): Point {
    return {
      x: this.padding + point.x * (this.chartWidth - 2 * this.padding),
      y:
        this.padding +
        (1 - (point.y - this.min) / (this.max - this.min)) * (this.chartHeight - 2 * this.padding),
    };
  }

  private pixelToNormalized(point: Point): Point {
    const x = (point.x - this.padding) / (this.chartWidth - 2 * this.padding);
    const y = this.min + (1 - (point.y - this.padding) / (this.chartHeight - 2 * this.padding)) * (this.max - this.min);
    
    return {
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
    };
  }

  private screenToSvg(screenPoint: Point): Point {
    const svgPoint = this.chartSvg.createSVGPoint();
    svgPoint.x = screenPoint.x;
    svgPoint.y = screenPoint.y;
    return svgPoint.matrixTransform(this.chartSvg.getScreenCTM()?.inverse());
  }

  // Event handlers
  private startDrag(target: 'start' | 'end' | 'control1' | 'control2', event: MouseEvent): void {
    this.isDragging = true;
    this.dragTarget = target;
    event.preventDefault();
  }

  private onMouseMove(event: MouseEvent): void {
    if (!this.isDragging || !this.dragTarget) return;

    const svgPoint = this.screenToSvg({ x: event.clientX, y: event.clientY });
    const normalizedPoint = this.pixelToNormalized(svgPoint);
    console.log(normalizedPoint);

    switch (this.dragTarget) {
      case 'start':
        this.points.start.y = normalizedPoint.y;
        break;
      case 'end':
        this.points.end.y = normalizedPoint.y;
        break;
      case 'control1':
        this.points.control1 = {
          x: Math.max(0, Math.min(1, normalizedPoint.x)),
          y: normalizedPoint.y,
        };
        break;
      case 'control2':
        this.points.control2 = {
          x: Math.max(0, Math.min(1, normalizedPoint.x)),
          y: normalizedPoint.y,
        };
        break;
    }

    this.render();
  }

  private onMouseUp(): void {
    if (this.isDragging) {
      console.log('Current config');
      console.log(this.currentCurve);
    }
    this.isDragging = false;
    this.dragTarget = null;
  }

  connectedCallback(): void {
    // Initial CSS variable update
    this.updateCssVariables();
  }

  disconnectedCallback(): void {
    this.abortController.abort();
  }
}

customElements.define('curve-editor', CurveEditor);

import * as d3 from 'd3';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as topojson from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { PlaceLocation } from '../../types/BibleBook';
import { placeSite } from '../../utils/places';
import styles from './MiddleEastMap.module.css';

interface BaseMap {
  countries: Topology;
  /** Lakes and rivers drawn faintly for orientation: Sea of Galilee, Dead Sea, Jordan, Nile, Euphrates, Tigris. */
  water: FeatureCollection<Geometry, { name: string; kind: 'lake' | 'river' }>;
}

// Built by `npm run places`. Vite gives it its own file under assets/, so the service worker
// saves it with the reader and the map also works offline.
let baseMap: Promise<BaseMap> | undefined;
export function loadBaseMap(): Promise<BaseMap> {
  baseMap ??= import('../../data/map/countries.json')
    .then(({ default: data }) => data as unknown as BaseMap)
    .catch((error: unknown) => {
      baseMap = undefined; // try again next time, e.g. after reconnecting
      throw error;
    });
  return baseMap;
}

/** Greece and Egypt to the Persian Gulf, Turkey to Yemen: the area the map is sized to. */
const HOME: Feature<Geometry> = {
  type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: [[19.5, 12], [60, 42]] },
};
const JERUSALEM: [number, number] = [35.2342, 31.7767];
const MAX_ZOOM = 64;
// Every place is framed at least this many degrees each way (about 330 km across), so a town near
// Jerusalem shows the whole land around it and Horeb shows the Gulf of Aqaba. Zoom in for more.
const MIN_FRAME = 1.5;
// Like the place details, the map does not name countries on contested borders.
const UNLABELLED = new Set(['Israel', 'Palestine', 'N. Cyprus', 'W. Sahara', 'Somaliland']);
const COLORS = {
  sea: '#dce8f2', land: '#fbf8f1', border: '#9a8f80', water: '#7ea3c4', country: '#8a7d6b',
  place: '#a0281e', placeFill: 'rgba(160, 40, 30, 0.2)', label: '#2c1810',
};

interface MiddleEastMapProps {
  /** The place to show. Without one, the map shows the Bible lands with Jerusalem marked. */
  place?: PlaceLocation;
  /** The place's name as the reader met it ("Dan"); defaults to the place's own name. */
  label?: string;
  /** Fill the rest of the screen below whatever sits above the map. */
  fill?: boolean;
  /** Small notes laid over the map, such as a legend or credits. */
  children?: React.ReactNode;
}

// Room left under the map: the page's bottom padding (10px) and body margin (8px).
const PAGE_BOTTOM = 18;
const MIN_HEIGHT = 320;

const MiddleEastMap: React.FC<MiddleEastMapProps> = ({ place, label, fill = false, children }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [layout, setLayout] = useState(0); // redraw after the window is resized
  const name = place ? label || place.name : 'Jerusalem';

  // Size the map to the screen before it is drawn, and again (then redraw) after a resize or rotation.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!fill || !container) return;
    const size = () => {
      const top = container.getBoundingClientRect().top + window.scrollY;
      container.style.height = `${Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - PAGE_BOTTOM))}px`;
    };
    size();
    let timer: number | undefined;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        size();
        setLayout((n) => n + 1);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
    };
  }, [fill]);

  useEffect(() => {
    const svgElement = svgRef.current;
    const container = containerRef.current;
    if (!svgElement || !container) return;
    let cancelled = false;
    const svg = d3.select(svgElement);
    const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([1, MAX_ZOOM]);

    const draw = (base: BaseMap) => {
      const width = container.clientWidth || 800; // jsdom (tests) has no layout
      const height = container.clientHeight || 600;
      svg.selectAll('*').remove();
      svg.attr('viewBox', `0 0 ${width} ${height}`);
      zoom.extent([[0, 0], [width, height]]);
      const projection = d3.geoNaturalEarth1().fitSize([width, height], HOME);
      const path = d3.geoPath(projection);
      const g = svg.append('g');

      const countries = topojson.feature(base.countries,
        base.countries.objects.countries as GeometryCollection) as FeatureCollection<Geometry>;
      g.append('g').selectAll('path').data(countries.features).join('path')
        .attr('class', 'country')
        .attr('d', (d) => path(d) ?? '')
        .attr('fill', COLORS.land)
        .attr('stroke', COLORS.border)
        .attr('stroke-width', 0.6)
        .attr('vector-effect', 'non-scaling-stroke');

      g.append('g').selectAll('path').data(base.water.features).join('path')
        .attr('class', (d) => `water ${d.properties.kind}`)
        .attr('d', (d) => path(d) ?? '')
        .attr('fill', (d) => (d.properties.kind === 'lake' ? COLORS.sea : 'none'))
        .attr('stroke', COLORS.water)
        .attr('stroke-width', (d) => (d.properties.kind === 'lake' ? 0.6 : 1))
        .attr('vector-effect', 'non-scaling-stroke');

      // Faint country names for orientation, each shown only once the country is wide enough on screen.
      const named = countries.features.filter((d) => !UNLABELLED.has(String(d.properties?.name ?? '')));
      const countryName = (d: Feature<Geometry>) => String(d.properties?.name ?? '');
      const widths = named.map((d) => {
        const [[left, top], [right, bottom]] = path.bounds(d);
        return Math.min(right - left, (bottom - top) * 3);
      });
      const countryLabels = g.append('g').attr('class', 'country-labels').attr('pointer-events', 'none')
        .selectAll('text').data(named).join('text')
        .attr('class', 'country-label')
        .attr('x', (d) => path.centroid(d)[0])
        .attr('y', (d) => path.centroid(d)[1])
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('fill', COLORS.country)
        .attr('font-style', 'italic')
        .text(countryName);

      // The place: a river as a line, a region, sea or island as a shaded shape, anything else as a dot.
      const point = place ? place.point : JERUSALEM;
      const shape: Feature<Geometry> | null = place?.geometry
        ? { type: 'Feature', properties: {}, geometry: place.geometry } : null;
      const isLine = !!shape && shape.geometry.type.endsWith('LineString');
      if (shape && place?.bands && shape.geometry.type === 'MultiPolygon') {
        // An uncertain region: nested bands, outermost first, shaded darker toward the most likely core.
        g.append('g').attr('class', 'place-bands').selectAll('path').data(shape.geometry.coordinates).join('path')
          .attr('class', 'place-shape band')
          .attr('d', (rings) => path({ type: 'Polygon', coordinates: rings }) ?? '')
          .attr('fill', COLORS.place)
          .attr('fill-opacity', 0.09)
          .attr('stroke', (_, i) => (i === 0 ? COLORS.place : 'none'))
          .attr('stroke-width', 1)
          .attr('stroke-dasharray', (_, i) => (i === 0 ? '5 4' : null))
          .attr('vector-effect', 'non-scaling-stroke');
      } else if (shape) {
        g.append('path').datum(shape)
          .attr('class', 'place-shape')
          .attr('d', path(shape) ?? '')
          .attr('fill', isLine ? 'none' : COLORS.placeFill)
          .attr('stroke', COLORS.place)
          .attr('stroke-width', isLine ? 3 : 1.5)
          .attr('stroke-linejoin', 'round')
          .attr('stroke-linecap', 'round')
          .attr('vector-effect', 'non-scaling-stroke');
      }
      const [x, y] = projection(point) ?? [0, 0];
      // A river's name sits just above the river, so it does not hide the line; an area's sits inside it.
      const [[lineLeft, lineTop], [lineRight]] = isLine && shape ? path.bounds(shape) : [[x, y], [x, y]];
      const dot = shape ? null : g.append('circle')
        .attr('class', 'place-marker')
        .attr('cx', x)
        .attr('cy', y)
        .attr('fill', COLORS.place)
        .attr('stroke', '#fff');
      const text = g.append('text')
        .attr('class', 'place-label')
        .attr('text-anchor', shape ? 'middle' : 'start')
        .attr('dominant-baseline', isLine ? 'auto' : 'middle')
        .attr('fill', COLORS.label)
        .attr('stroke', '#fff')
        .attr('paint-order', 'stroke')
        .attr('stroke-linejoin', 'round')
        .text(name);

      // Keep the dot and labels the same size on screen at every zoom.
      const resize = (k: number) => {
        dot?.attr('r', 5 / k).attr('stroke-width', 1.5 / k);
        text.attr('font-size', 15 / k).attr('stroke-width', 3 / k)
          .attr('x', isLine ? (lineLeft + lineRight) / 2 : shape ? x : x + 9 / k)
          .attr('y', isLine ? lineTop - 8 / k : y);
        countryLabels.attr('font-size', 12 / k)
          .attr('display', (d, i) => (widths[i] * k > countryName(d).length * 7 ? null : 'none'));
      };
      zoom.on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        g.attr('transform', event.transform.toString());
        resize(event.transform.k);
      });
      svg.call(zoom);
      resize(1);

      // Frame the place: the whole shape, and at least MIN_FRAME degrees around its middle.
      // Without a place, Jerusalem as before.
      const [[west, south], [east, north]] = shape ? d3.geoBounds(shape) : [point, point];
      const [midLon, midLat] = [(west + east) / 2, (south + north) / 2];
      const target: Feature<Geometry> = {
        type: 'Feature', properties: {}, geometry: {
          type: 'MultiPoint',
          coordinates: [
            [Math.min(west, midLon - MIN_FRAME), Math.min(south, midLat - MIN_FRAME)],
            [Math.max(east, midLon + MIN_FRAME), Math.max(north, midLat + MIN_FRAME)],
          ],
        },
      };
      const [[x0, y0], [x1, y1]] = path.bounds(target);
      const k = place
        ? Math.max(1, Math.min(MAX_ZOOM, 0.8 / Math.max((x1 - x0) / width, (y1 - y0) / height)))
        : 4;
      const [cx, cy] = place ? [(x0 + x1) / 2, (y0 + y1) / 2] : [x, y];
      const view = d3.zoomIdentity.translate(width / 2, height / 2).scale(k).translate(-cx, -cy);
      const reduceMotion = typeof window.matchMedia !== 'function'
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) svg.call(zoom.transform, view);
      else svg.transition().duration(900).call(zoom.transform, view);
    };

    loadBaseMap().then(
      (base) => {
        if (cancelled) return;
        setFailed(false);
        draw(base);
      },
      (error: unknown) => {
        if (cancelled) return;
        console.error('Map render error:', error);
        setFailed(true);
      });

    return () => {
      cancelled = true;
      svg.interrupt();
      svg.on('.zoom', null);
      svg.selectAll('*').remove();
    };
  }, [place, name, attempt, layout]);

  const description = place
    ? `Map showing ${name}: ${placeSite(place)}`
    : 'Map of the Bible lands with Jerusalem marked';

  return (
    <div ref={containerRef} className={styles.mapContainer}>
      {failed && (
        <p role="alert" className={styles.status}>
          The map couldn’t be loaded. Check your connection and try again.{' '}
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </p>
      )}
      <svg
        ref={svgRef}
        role="img"
        aria-label={description}
        style={{ width: '100%', height: '100%', display: 'block', background: COLORS.sea }}
      />
      {children}
    </div>
  );
};

export default MiddleEastMap;

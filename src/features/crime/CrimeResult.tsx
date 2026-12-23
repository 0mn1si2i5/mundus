import { useMemo, useState } from 'react';
import type { Locale } from '../../i18n/messages';
import { useAppStore } from '../../state/appStore';
import { COUNTRY_NAMES } from '../globe/countryNames';
import modeStyles from '../modes/ModeResult.module.css';
import { useCrimeSelection, type Country, type Region } from './crimeData';
import styles from './CrimeResult.module.css';
import { useCrimeSurfaceStatus } from './crimeSurfaceStatus';

const COPY = {
  zh: {
    title: '暴力犯罪地图',
    world: '故意杀人受害率',
    domestic: '暴力犯罪率（FBI 口径）',
    metric: '每十万人故意杀人受害人数',
    domesticMetric: '每十万居民暴力犯罪宗数',
    globe: '美国统计指标',
    year: '统计年份',
    latest: '各地最近可比年份',
    fixed: '统一 2022 年',
    worldLevel: '全国',
    ocean: '海洋',
    missing: '无可用数据',
    sea: '所选坐标位于海上。',
    emptyCountry: '这个地区在所选时段没有可用数据。',
    absent: '所选地点没有可对应的地方记录。',
    unknown: '此行政区缺少可核实的同期数值。',

    pending: '正在读取数据…',
    failed: '数据未能加载。',
    retry: '重新加载',
    country: '国家或地区',
    district: '行政区',
    select: '请选择',
    legend: '每十万人',
    unavailable: '无数据',
    national: '全国参考',
    victims: '受害者',
    people: '人口',
    cases: '犯罪宗数',
    source: '来源及口径',
    coverage: '覆盖',
    local: '有值的地方单元',
    note: '各地的记录制度和完整性有差异。',
    domesticNote:
      '县级暴力犯罪含 FBI 定义的四类案件：谋杀及非过失杀人、强奸、抢劫和严重袭击。州级参考另列。',

    localPacks: '个国家或地区有分区统计',
    disputed: '归属有争议',
    disputedNote: '本图不为这里分配犯罪统计。',
  },
  en: {
    title: 'Violent Crime Atlas',
    world: 'Homicide victims',
    domestic: 'Violent crime (FBI definition)',
    metric: 'Intentional homicide victims per 100,000',
    domesticMetric: 'Violent offences per 100,000 residents',
    globe: 'U.S. measures',
    year: 'Observation year',
    latest: 'Latest comparable year by area',
    fixed: '2022 everywhere',
    worldLevel: 'National',
    ocean: 'Ocean',
    missing: 'No data',
    sea: 'This point is in the ocean.',
    emptyCountry:
      'No figure is available for this area in the selected period.',
    absent: 'No local record matches this point.',
    unknown: 'No verified local figure in the selected period.',

    pending: 'Loading data…',
    failed: 'The data could not be loaded.',
    retry: 'Try again',
    country: 'Country or territory',
    district: 'Administrative area',
    select: 'Choose a place',
    legend: 'Per 100,000',
    unavailable: 'No data',
    national: 'National reference',
    victims: 'Victims',
    people: 'Population',
    cases: 'Offences',
    source: 'Source and method',
    coverage: 'Coverage',
    local: 'local areas with a value',
    note: 'Recording practices and completeness vary.',
    domesticNote:
      'County figures use the FBI definition of violent crime, covering murder and nonnegligent manslaughter, rape, robbery and aggravated assault. State estimates appear separately.',

    localPacks: 'countries or territories with regional data',
    disputed: 'Disputed area',
    disputedNote: 'Crime statistics are unassigned here.',
  },
};
const ZH_LEVELS: Record<string, string> = {
  municipality: '市级行政区',
  province: '省',
  republic: '共和国',
  state: '州',
  district: '地区',
  department: '省级行政区',
  'metropolitan city': '广域市',
  canton: '县级行政区',
  region: '地区',
  prefecture: '都道府县',
  territory: '地区',
  county: '县级行政区',
  city: '市',
  'OECD TL2': '统计大区（TL2）',
  'OECD TL3': '统计分区（TL3）',
};
const GEOGRAPHIC_LEVELS: Record<string, [string, string]> = {
  AUS: ['州或领地', 'State or territory'],
  AUT: ['联邦州', 'Federal state'],
  BGR: ['州', 'Province'],
  CAN: ['省或地区', 'Province or territory'],
  CHE: ['州', 'Canton'],
  CRI: ['规划区', 'Planning region'],
  DEU: ['县或非县辖市', 'District or independent city'],
  DNK: ['统计分区', 'Statistical province'],
  HRV: ['县或首都市', 'County or capital city'],
  JPN: ['都道府县', 'Prefecture'],
  KOR: ['广域级行政区', 'Province-level area'],
  NLD: ['统计分区（COROP）', 'Statistical area (COROP)'],
  TUR: ['省', 'Province'],
};
function levelLabel(level: string, locale: Locale, country: Country | null) {
  if (country?.iso === 'USA') {
    const usLevels: Record<string, string> = {
      county: '县',
      parish: '堂区（县级）',
      borough: '自治镇（县级）',
      'city and borough': '市镇合一（县级）',
      'census area': '普查区（县级）',
      municipality: '自治市（县级）',
      'independent city': '独立市（县级）',
      district: '联邦特区',
    };
    return locale === 'zh' ? (usLevels[level] ?? level) : level;
  }
  if (country?.iso === 'ARG' && level === 'department')
    return locale === 'zh' ? '二级行政区' : 'Department or partido';
  if (country?.iso === 'PER' && level === 'province')
    return locale === 'zh' ? '省（二级行政区）' : 'Province';
  const local =
    level.startsWith('OECD TL') &&
    country?.iso &&
    GEOGRAPHIC_LEVELS[country.iso];
  return local
    ? local[locale === 'zh' ? 0 : 1]
    : locale === 'zh'
      ? (ZH_LEVELS[level] ?? level)
      : level;
}

const REPORTING_NOTES: Record<string, [string, string]> = {
  BRA: [
    '巴西警务口径，抢劫致死和伤害致死另计。',
    'Brazil’s police series counts fatal robbery and fatal bodily injury separately.',
  ],
  PER: [
    '统计局校正全国漏报后，按比例分配至地方。',
    'The statistics office distributes its national undercount adjustment proportionally across local areas.',
  ],
};

function regionName(region: Region, country: Country | null, locale: Locale) {
  if (locale === 'zh') {
    if (region.nameZh) return region.nameZh;
    if (country?.iso === 'FRA' && region.id === 'FR-01') return '安省（Ain）';
  }
  return region.name;
}

function RegionPicker({
  rows,
  selected,
  country,
  stateReferences,
  locale,
  onSelect,
}: {
  rows: Region[];
  selected: Region | null;
  country: Country | null;
  stateReferences?: Record<string, { name: string }>;
  locale: Locale;
  onSelect: (point: [number, number]) => void;
}) {
  const t = COPY[locale];
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const large = rows.length > 400;
  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{Mark}/gu, '')
      .toLowerCase();
  const options = useMemo(() => {
    const collator = new Intl.Collator(locale);
    const names = rows.map((row) => ({
      row,
      name: regionName(row, country, locale),
    }));
    const counts = new Map<string, number>();
    for (const { name } of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    return names
      .map((x) => ({
        ...x,
        label: counts.get(x.name)! > 1 ? x.name + ' · ' + x.row.id : x.name,
        search: normalize(
          [
            x.name,
            x.row.id,
            stateReferences?.[x.row.id.slice(0, 2)]?.name,
            ...(x.row.cityNames ?? []),
          ].join(' '),
        ),
      }))
      .sort((a, b) => collator.compare(a.name, b.name));
  }, [rows, country, stateReferences, locale]);
  const filtered = query
    ? options.filter((o) => o.search.includes(normalize(query.trim())))
    : options;
  const visible = large && !showAll ? filtered.slice(0, 80) : filtered;
  const current = selected && options.find((o) => o.row.id === selected.id);
  const listed =
    current && !visible.some((o) => o.row.id === current.row.id)
      ? [current, ...visible]
      : visible;
  return (
    <>
      {large && (
        <label>
          {locale === 'zh' ? '查找行政区' : 'Find an area'}
          <input
            type="search"
            value={query}
            placeholder={
              country?.iso === 'USA'
                ? locale === 'zh'
                  ? '县、州、主要城市或县代码'
                  : 'County, state, major city or FIPS'
                : locale === 'zh'
                  ? '输入名称或行政区代码'
                  : 'Name or area code'
            }
            onChange={(e) => {
              setQuery(e.target.value);
              setShowAll(false);
            }}
          />
        </label>
      )}
      <label>
        {t.district}
        <select
          aria-label={t.district}
          value={selected?.id ?? ''}
          onChange={(e) => {
            const row = rows.find((r) => r.id === e.target.value);
            if (row) onSelect(row.point);
          }}
        >
          <option value="" disabled>
            {t.select}
          </option>
          {listed.map(({ row, label }) => (
            <option key={row.id} value={row.id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {large && !showAll && filtered.length > visible.length && (
        <button
          type="button"
          className={styles.showAreas}
          onClick={() => setShowAll(true)}
        >
          {locale === 'zh'
            ? '显示全部 ' + filtered.length + ' 个匹配项'
            : 'Show all ' + filtered.length + ' matches'}
        </button>
      )}
      {large && filtered.length === 0 && (
        <small role="status">
          {locale === 'zh' ? '没有匹配的行政区' : 'No matching areas'}
        </small>
      )}
    </>
  );
}

export default function CrimeResult({ locale }: { locale: Locale }) {
  const {
    world,
    period,
    point,
    disputed,
    metric,
    id,
    country,
    summary,
    pack,
    region,
    stateReference,
    worldStatus,
    packStatus,
    retryWorld,
    retryPack,
  } = useCrimeSelection();
  const selectPoint = useAppStore((s) => s.selectPoint);
  const setMetric = useAppStore((s) => s.setCrimeMetric);
  const setPeriod = useAppStore((s) => s.setCrimePeriod);
  const t = COPY[locale];
  const surface = useCrimeSurfaceStatus();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = useMemo(
    () =>
      world
        ? Object.entries(world.countries)
            .map(([key]) => ({
              id: key,
              name: COUNTRY_NAMES[key]?.[locale] ?? key,
            }))
            .sort((a, b) => a.name.localeCompare(b.name, locale))
        : [],
    [world, locale],
  );
  function go(xy: [number, number]) {
    selectPoint({ longitude: xy[0], latitude: xy[1] });
  }
  function nationalTarget(c: Country) {
    return { latitude: c.point[1], longitude: c.point[0] };
  }
  const domestic = metric === 'us-violent';

  const value = disputed
    ? null
    : summary
      ? (region?.rate ?? null)
      : (country?.rate ?? null);
  const year = disputed ? undefined : summary ? region?.year : country?.year;
  const yearLabel = (y: number) => (locale === 'zh' ? y + ' 年' : String(y));
  const interval =
    world && world.window.start + '–' + yearLabel(world.window.end);
  const periodLabel = period === '2022' ? yearLabel(2022) : interval;
  const reportingNote = region && country?.iso && REPORTING_NOTES[country.iso];
  const method = country?.nationalMethod;
  const quality =
    country?.nationalSource === 'who'
      ? locale === 'zh'
        ? '世卫组织估计'
        : 'WHO estimate'
      : method === 'adjusted'
        ? locale === 'zh'
          ? '经调整'
          : 'adjusted'
        : method === 'estimated'
          ? locale === 'zh'
            ? '估计值'
            : 'estimate'
          : null;
  const hasNationalRef = !!summary && !domestic && country?.rate != null;
  const error =
    worldStatus === 'error' || (!!summary && packStatus === 'error');
  const loading =
    worldStatus === 'pending' || (!!summary && packStatus === 'pending');
  const empty = disputed
    ? t.disputedNote
    : !id
      ? t.sea
      : summary
        ? region
          ? t.unknown
          : t.absent
        : t.emptyCountry;
  const countryName = id ? (COUNTRY_NAMES[id]?.[locale] ?? id) : t.ocean;
  const source =
    (region?.source && pack?.sources?.[region.source]) || pack?.source;
  const sourceLabel = source?.[locale === 'zh' ? 'shortZh' : 'shortEn'];
  const stateSource =
    stateReference?.source && pack?.sources?.[stateReference.source];
  const boundary = source?.boundaryUrl ? source : pack?.source;
  const nationalSource =
    country && world?.nationalSources[country.nationalSource ?? 'wdi'];
  return (
    <aside
      className={`${modeStyles.result} ${styles.card}`}
      aria-label={t.title}
      data-crime-result=""
    >
      <section aria-live="polite" className={styles.readout}>
        <small>
          {year ? yearLabel(year) : periodLabel}
          {id && (
            <>
              {' '}
              ·{' '}
              {region
                ? levelLabel(region.level, locale, country)
                : summary
                  ? country?.iso === 'USA'
                    ? locale === 'zh'
                      ? '县及县级等同区'
                      : 'County or county equivalent'
                    : summary.levels
                        .map((s) => levelLabel(s, locale, country))
                        .join(' / ')
                  : t.worldLevel}
            </>
          )}
        </small>
        <h2>
          {disputed
            ? t.disputed
            : region
              ? regionName(region, country, locale)
              : countryName}
        </h2>
        {region && !disputed && (
          <span className={styles.country}>
            {countryName} · {domestic ? t.domestic : t.world}
          </span>
        )}
        {!region && !disputed && (
          <span className={styles.country}>
            {domestic ? t.domestic : t.world}
          </span>
        )}
        <strong className={styles.number}>
          {loading || error || value === null ? '—' : number.format(value)}
        </strong>
        <span>{domestic ? t.domesticMetric : t.metric}</span>
        {error ? (
          <p>
            {t.failed}{' '}
            <button
              type="button"
              onClick={worldStatus === 'error' ? retryWorld : retryPack}
            >
              {t.retry}
            </button>
          </p>
        ) : loading ? (
          <p>{t.pending}</p>
        ) : value === null ? (
          <p>{empty}</p>
        ) : null}
        {!disputed && !summary && quality && value !== null && (
          <small>{quality}</small>
        )}
        {!disputed && reportingNote && value !== null && (
          <small>{reportingNote[locale === 'zh' ? 0 : 1]}</small>
        )}
        {!disputed && sourceLabel && value !== null && (
          <small>{sourceLabel}</small>
        )}
        <dl>
          {!disputed && region?.victims != null && (
            <>
              <dt>{t.victims}</dt>
              <dd>{number.format(region.victims)}</dd>
            </>
          )}
          {!disputed && region?.cases != null && (
            <>
              <dt>{t.cases}</dt>
              <dd>{number.format(region.cases)}</dd>
            </>
          )}
          {!disputed && region?.population != null && (
            <>
              <dt>
                {region.source === 'us-fbi-county'
                  ? locale === 'zh'
                    ? '上报机构服务人口'
                    : 'Population served'
                  : t.people}
              </dt>
              <dd>{number.format(region.population)}</dd>
            </>
          )}
          {!disputed && stateReference?.rate != null && (
            <>
              <dt>
                {locale === 'zh' ? '州级参考' : 'State reference'} ·{' '}
                {stateReference.name} · {yearLabel(stateReference.year!)}
              </dt>
              <dd>{number.format(stateReference.rate)}</dd>
            </>
          )}
          {!disputed && hasNationalRef && (
            <>
              <dt>
                {t.national}
                {country?.year ? ' · ' + yearLabel(country.year) : ''}
              </dt>
              <dd>
                {number.format(country!.rate!)}
                {quality && ' · ' + quality}
              </dd>
            </>
          )}
        </dl>
      </section>
      {surface.failed && (
        <p role="status">
          {locale === 'zh'
            ? '部分地图边界未能加载。'
            : 'Some map boundaries could not be loaded.'}{' '}
          <button type="button" onClick={surface.retry}>
            {t.retry}
          </button>
        </p>
      )}
      {world && (
        <div className={styles.legend} aria-label={t.legend}>
          <div className={styles.scale}>
            {world.palette.map((color, i) => (
              <span key={color}>
                <i style={{ background: color }} />
                <small>
                  {[0, ...world.scales[metric]][i]}
                  {i === world.palette.length - 1 ? '+' : ''}
                </small>
              </span>
            ))}
          </div>
          <div className={styles.legendFoot}>
            <span>{t.legend}</span>
            <span>
              <i style={{ background: world.missingColor }} />
              {t.unavailable}
            </span>
          </div>
        </div>
      )}
      {world && (
        <div className={styles.pickers}>
          <label>
            {t.year}
            <select
              aria-label={t.year}
              value={period}
              onChange={(e) =>
                setPeriod(e.target.value === '2022' ? '2022' : 'latest')
              }
            >
              <option value="latest">
                {t.latest} · {interval}
              </option>
              <option value="2022">{t.fixed}</option>
            </select>
          </label>
          <label>
            {t.country}
            <select
              aria-label={t.country}
              value={id ?? ''}
              onChange={(e) => {
                const entry = world.countries[e.target.value];
                if (entry) {
                  if (domestic && entry.iso !== 'USA')
                    setMetric('homicide', nationalTarget(entry));
                  else go(entry.point);
                }
              }}
            >
              <option value="" disabled>
                {t.select}
              </option>
              {options.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {pack && (
            <RegionPicker
              key={summary?.file}
              rows={pack.rows}
              stateReferences={pack.stateReferences}
              selected={region}
              country={country}
              locale={locale}
              onSelect={go}
            />
          )}
        </div>
      )}
      {country?.iso === 'USA' && country['us-violent'] && (
        <fieldset className={styles.usMeasures}>
          <legend>{t.globe}</legend>
          <div className={styles.metrics}>
            <button
              type="button"
              aria-pressed={!domestic}
              onClick={() => setMetric('homicide')}
            >
              {t.world}
            </button>
            <button
              type="button"
              aria-pressed={domestic}
              onClick={() => setMetric('us-violent')}
            >
              {t.domestic}
            </button>
          </div>
        </fieldset>
      )}
      <details className={styles.methods}>
        <summary>{t.source}</summary>
        <p>{domestic ? t.domesticNote : t.note}</p>
        {world && period === 'latest' && (
          <p>
            {locale === 'zh'
              ? '以各地最新全国记录的年份中位数（' +
                yearLabel(world.window.center) +
                '）为中心，前后三年内，每个行政区取自己最近的一条可核实记录。'
              : 'Each area uses its latest verified record within three years of ' +
                world.window.center +
                ', the median of the latest national observation years.'}
          </p>
        )}
        {source && source.url !== boundary?.boundaryUrl && (
          <p>
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.label}
            </a>{' '}
            ·{' '}
            {source.licenseUrl ? (
              <a href={source.licenseUrl} target="_blank" rel="noreferrer">
                {source.license}
              </a>
            ) : (
              source.license
            )}
          </p>
        )}
        {stateSource && (
          <p>
            {locale === 'zh' ? '州级参考来自 ' : 'State reference from '}
            <a href={stateSource.url} target="_blank" rel="noreferrer">
              {stateSource.label}
            </a>
          </p>
        )}
        {source?.populationUrl && (
          <p>
            <a href={source.populationUrl} target="_blank" rel="noreferrer">
              {locale === 'zh' ? '同期人口来源' : 'Population denominator'}
            </a>
          </p>
        )}
        {boundary?.boundaryUrl && (
          <p>
            <a href={boundary.boundaryUrl} target="_blank" rel="noreferrer">
              {locale === 'zh' ? '行政区边界来源' : 'Administrative boundaries'}
            </a>
            {boundary.licenseUrl && (
              <>
                {' '}
                ·{' '}
                <a href={boundary.licenseUrl} target="_blank" rel="noreferrer">
                  {locale === 'zh' ? '许可条款' : 'Licence terms'}
                </a>
              </>
            )}
          </p>
        )}
        {!domestic && country?.rate != null && nationalSource && (
          <p>
            <a href={nationalSource.url} target="_blank" rel="noreferrer">
              {nationalSource[locale]}
            </a>
            {' · '}
            {country.nationalReporter || nationalSource.license}
          </p>
        )}
        {source?.[locale === 'zh' ? 'noteZh' : 'noteEn'] && (
          <p>{source[locale === 'zh' ? 'noteZh' : 'noteEn']}</p>
        )}
        {summary && (
          <p>
            {summary.withRate} / {summary.units} {t.local}
          </p>
        )}
        {world && (
          <p>
            {Object.values(world.countries).filter((c) => c.homicide).length}{' '}
            {t.localPacks}
          </p>
        )}
        <p>
          <a
            href={import.meta.env.BASE_URL + 'data/crime/coverage.csv'}
            download
          >
            {locale === 'zh' ? '各国覆盖表（CSV）' : 'Country coverage (CSV)'}
          </a>{' '}
          ·{' '}
          <a
            href={import.meta.env.BASE_URL + 'data/crime/SOURCES.txt'}
            target="_blank"
            rel="noreferrer"
          >
            {locale === 'zh' ? '完整来源与许可' : 'Credits and licences'}
          </a>
        </p>
        <small>
          {point.latitude.toFixed(3)}°, {point.longitude.toFixed(3)}°
        </small>
      </details>
    </aside>
  );
}

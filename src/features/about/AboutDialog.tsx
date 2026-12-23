import type { Locale } from '../../i18n/messages';
import { messages } from '../../i18n/messages';
import urbanIsolationManifest from '../../data/manifests/urban-isolation.json';
import { Dialog } from '../controls/Dialog';
import styles from './AboutDialog.module.css';
import { isReshapedMetric } from '../reshaped/metrics';

interface Credit {
  name: string;
  use: string;
  notice: string;
  links: readonly { label: string; href: string }[];
}

const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/';
const HAS_GDP = isReshapedMetric('gdp');

const COPY = {
  zh: {
    title: '关于 Mundus',
    description:
      'Mundus 是一个交互式三维地球：选择一种观察方式，转动地球，看见一个清楚的发现。在浏览器中交互查看离线模型结果，并就地计算几何和日照观察。',
    close: '关闭',
    methods: '观察与方法',
    sources: '数据来源与许可',
    software: '软件',
    softwareText: '源代码与第三方软件许可：',
    repository: 'GitHub 仓库',
    notices: '第三方许可声明',
    methodItems: [
      [
        '暴力犯罪地图',
        '默认采用可比时段内各地最近的统计年份，结果显示实际年份。也可统一查看 2022 年。全球颜色表示每十万人故意杀人受害率，国内分区按同地同期人口计算，或使用机构发布的率。资料不足和归属有争议的地区单独标记。美国按县及县级等同区展示。故意杀人注明警务记录、死亡登记或模型估计，暴力犯罪采用 FBI 四类犯罪定义。',
      ],
      [
        '地球另一端',
        '对跖点按球面几何在本地计算。端点附近的实线贴合地表，虚线表示穿过不透明地球内部的剖面。最近城市只在捆绑的 GeoNames 主要城市快照中比较，不代表最近的聚居点或行政区划。',
      ],
      [
        '姓氏观察',
        '社区整理的常见姓氏快照，不是统一的官方排名；有数字排名时显示第一位，部分国家为人工整理、未逐条核实。中文译名、本国文字写法和两处拼写更正由 Mundus 审校。',
      ],
      [
        '日照线',
        '太阳位置与晨昏线采用 NOAA/Meeus 近似算法，仅供教育参考，不能用于导航、航空或法定时间。',
      ],
      [
        '陆路接力',
        '把每个国家或地区按 Mundus 高精度边界（Natural Earth）拆成互不相连的陆块；两块陆地共用一段边界线才算接壤，只在一点相接不算。飞地和海外领土不能借道本土，例如法属圭亚那让法国与巴西接壤，却不把南美洲连到欧洲。简化几何漏掉的中国—澳门、博茨瓦纳—赞比亚两段边界经审定补入，只经坦噶尼喀湖湖面的刚果（金）—坦桑尼亚边界不算接壤；另计入 7 座审定的跨海桥梁和隧道，不计渡轮。边界数只计国家或地区之间的穿越。结果只反映边界视图中的陆地连通，不代表口岸开放、签证或实际通行。',
      ],
      [
        '城市邻近性',
        '使用 GHSL 城市中心数据库（R2024A）2025 年人口。层级邻近距离是从一座人口 ≥100 万的城市出发、到最近一座人口至少为其 α 倍的城市中心的大圆距离；α 越大门槛越高，距离呈阶梯式增长。单城观察只反映几何与人口规模。全球分区采用交通时间 − k × log₁₀(人口) 的加法得分，在人口 ≥10 万的中心之间比较；人口每大十倍，得分减去 k 小时。使用 MAP 2019 估计摩擦面与约 4 km 网格，结果按档位离线计算；颜色区分归属，明度反映 GHS-POP 2020 人口密度。仅按约 15 km 显示网格采样，计算仍在 1/30° 网格上进行，中心切换阈值和父城市不变。这是负责人于 2026-10-12 作出的决定，替代提案 D5 原来的“按 1/30° 显示”；以后提高显示精度需另行审批。路径按 Natural Earth 实控边界及公开开放表计算，绘制使用 Mundus 中国视角；争议区画斜纹隐藏归属，模型不计渡轮，粗网格可能将约 7 km 内的水道视为相通。中心归属切换阈值仅描述中心单元，不代表整座城区消失。相邻城市可能合并为一个 GHSL 中心。这是透明思想实验，不测量通勤、就医、实际统辖或经济联系。',
      ],
      [
        '变形地球',
        `方法采用 2020 年人口、${HAS_GDP ? 'PPP GDP、' : ''}化石燃料与水泥 CO₂ 排放和夜光快照，在等积圆柱网格上离线计算 Gastner–Seguy–More（2018）连续面积变形图。国家值由 Mundus 国家栅格聚合，边界沿用 Mundus 国家视角。海洋、南极和缺失单元用平均密度填充；真实零值使用平均密度 1% 的显示下限。连续变形无法压到应得大小的多余面积画成斜线，实色核心面积表达指标份额。${HAS_GDP ? 'GDP 是以 2021 年国际元计的模型下采样估计；' : ''}夜光是有饱和上限的相对亮度指数。`,
      ],
      [
        '真实大小',
        '国家轮廓取自 Natural Earth 1:110m，先绕地轴平移经度，再沿经线移到选中点，整体转动保持形状和面积。国家最大一块陆地的中心落在选中点上。面积由简化轮廓在球面上算出，与官方面积会有差别。“网络地图放大”是轮廓在 Web 墨卡托地图上的面积与真实面积之比，地图只画到约南北纬 85°。',
      ],
      [
        '半人口圈',
        '把 GHS-POP 2020 年 30 角秒人口栅格按像元中心汇总到 0.25° 网格（赤道处约 28 公里），在浏览器中按球面大圆距离逐公里累加，求出以选中地点为圆心、装下世界一半人口所需的半径；滑块可改为任意半径。格子按中心点计入或不计入圆，所以半径小于约 200 公里时只是粗略结果。“世界最小的半人口圈”由同一网格离线搜索得到（2° 粗筛后在 0.25° 和 0.05° 上细化），只代表这一网格下的结果。人口为模型估计，不是普查数字。',
      ],
      [
        '国名本义',
        '每个国家的名字字面上是什么意思，由 Mundus 逐条撰写。英文词源以已停刊的 CIA World Factbook “国名词源”条目（公共领域）为主干核对，凡与其不同或补充之处都列出依据。词源常有多种说法：地球上只写最常见的一种，有争议的加问号，本义未知的不写字面义。中文名按音译、意译、音意合译、本国汉字名和简称分类。',
      ],
      [
        '气候孪生',
        'Köppen-Geiger 分类取自 Beck 等（2023）1991–2020 年气候平均图，0.1° 网格原样使用，不重新分类；地图只在 Natural Earth 陆地上着色，图例颜色沿用数据集。选点或城市落在水面格子时，采用两格内最近的陆地格。同纬度和远方同气候的城市只在 GeoNames 主要城市快照中比较，按人口排序，同纬度每种气候只列一座、远方每个国家只列一座。这是气候平均类型，不是天气，也不代表某一年。',
      ],
    ] as const,
    credits: [
      {
        name: 'Natural Earth',
        use: '国家边界与地球矢量底图，也是真实大小的国家轮廓。边界采用 Natural Earth 中国视角数据，台湾单独显示；地图边界不构成对领土地位的法律认定。',
        notice: 'Made with Natural Earth · 公共领域数据',
        links: [
          { label: '来源', href: 'https://www.naturalearthdata.com/' },
          {
            label: '使用条款',
            href: 'https://www.naturalearthdata.com/about/terms-of-use/',
          },
        ],
      },
      {
        name: 'GeoNames',
        use: '城市搜索与最近主要城市',
        notice: '包含 GeoNames 数据，按 CC BY 4.0 许可，不提供任何保证。',
        links: [
          { label: '来源', href: 'https://www.geonames.org/' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: '常见姓氏数据',
        use: '姓氏观察',
        notice:
          'Popular Names by Country v1.2（CC0，源自维基百科姓氏列表，CC BY-SA 4.0）；瑞典统计局 2012 年姓名统计；伊朗姓氏频率样本（Apache-2.0）；Pulse Nigeria 非洲常见姓氏列表。',
        links: [
          {
            label: '数据集',
            href: 'https://github.com/sigpwned/popular-names-by-country-dataset/tree/v1.2',
          },
          {
            label: '维基百科列表',
            href: 'https://en.wikipedia.org/wiki/Lists_of_most_common_surnames',
          },
          {
            label: '伊朗样本',
            href: 'https://github.com/farbodbj/iranian-surname-frequencies',
          },
          {
            label: 'Pulse Nigeria',
            href: 'https://www.pulse.ng/story/these-are-the-most-common-surnames-in-every-african-country-2024121210174957832',
          },
        ],
      },
      {
        name: 'GHSL Urban Centre Database',
        use: '城市邻近性',
        notice: `${urbanIsolationManifest.attribution} · CC BY 4.0`,
        links: [
          {
            label: '数据集页面',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_ucdb_2024.php',
          },
          { label: 'GHSL · CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Malaria Atlas Project · OpenStreetMap',
        use: '全球分区交通时间模型',
        notice:
          'MAP 2019 Global Motorized Friction Surface · Weiss 等（2020）· CC BY 4.0。道路输入含 © OpenStreetMap contributors（ODbL）；仅分发计算结果，不分发摩擦面。',
        links: [
          {
            label: 'MAP 数据与方法',
            href: 'https://malariaatlas.org/research-project/accessibility-to-cities/',
          },
          { label: '论文', href: 'https://doi.org/10.1038/s41591-020-1059-1' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
          {
            label: 'OpenStreetMap 署名与条款',
            href: 'https://www.openstreetmap.org/copyright',
          },
        ],
      },
      {
        name: 'GHS-POP R2023A · 2020',
        use: '全球分区人口密度明度',
        notice:
          'European Commission, Joint Research Centre · GHS-POP R2023A V1.0 · CC BY 4.0。只用于显示明度，不参与城市竞争得分。',
        links: [
          {
            label: '数据集页面',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'GHS-POP R2023A',
        use: '变形地球与半人口圈 · 2020 年人口',
        notice:
          'European Commission, Joint Research Centre（JRC），GHS-POP R2023A V1-0 · CC BY 4.0。人口为模型估计。',
        links: [
          {
            label: '数据集',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Kummu et al. GDP v4',
        use: '变形地球 · 2020 年 PPP GDP',
        notice:
          'Kummu et al.，全球下采样 GDP 网格 v4 · CC BY 4.0。以 2021 年国际元计的购买力平价估计，不是当地货币或名义 GDP。',
        links: [
          { label: '数据集', href: 'https://zenodo.org/records/18429133' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'GCP-GridFED v2025.1',
        use: '变形地球 · 2020 年 CO₂ 排放',
        notice:
          'Jones et al.，GCP-GridFED v2025.1 · CC BY 4.0。石油、煤、天然气与水泥煅烧的月度排放加总；不含国际航运/航空燃料与水泥碳化吸收，部分海上排放未归属陆地单元。',
        links: [
          { label: '数据集', href: 'https://zenodo.org/records/17467681' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Harmonized DMSP–VIIRS NTL v10',
        use: '变形地球 · 2020 年夜光',
        notice:
          'Li, Zhou, Zhao & Zhao，协调化 DMSP–VIIRS 夜光 v10 · CC BY 4.0。DN 0–63 为相对亮度指数，存在传感器饱和，不是物理辐亮度。',
        links: [
          {
            label: '数据集',
            href: 'https://figshare.com/articles/dataset/9828827/10',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'CIA World Factbook · factbook.json',
        use: '国名本义 · 国名词源核对主干',
        notice:
          'CIA World Factbook 为美国政府作品，属公共领域；通过 factbook.json 镜像（CC0）固定版本读取。字面义与说明由 Mundus 改写，不代表 CIA 观点。',
        links: [
          {
            label: '镜像',
            href: 'https://github.com/factbook/factbook.json',
          },
          {
            label: 'CC0',
            href: 'https://creativecommons.org/publicdomain/zero/1.0/',
          },
        ],
      },
      {
        name: '暴力犯罪统计与观测年份',
        use: '国家与地方统计和边界',
        notice:
          '各数据包注明年份、发布机构、定义和许可。全国参考包含世界卫生组织的杀人死亡率估计（CC BY 4.0）。',
        links: [
          {
            label: '数据来源、边界署名及许可',
            href: './data/crime/SOURCES.txt',
          },
        ],
      },
      {
        name: 'Köppen-Geiger（Beck 等 2023）',
        use: '气候孪生',
        notice:
          'Beck, H.E. 等（2023）High-resolution (1 km) Köppen-Geiger maps for 1901–2099 based on constrained CMIP6 projections, Scientific Data 10, 724 · 数据版本 V2 · CC BY 4.0。',
        links: [
          {
            label: '数据集',
            href: 'https://doi.org/10.6084/m9.figshare.21789074',
          },
          { label: '论文', href: 'https://doi.org/10.1038/s41597-023-02549-6' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
    ] satisfies readonly Credit[],
  },
  en: {
    title: 'About Mundus',
    description:
      'Mundus is an interactive globe: choose a way of observing, turn the Earth, and see one clear finding. Explore offline model results and local geometry and sunlight calculations in your browser.',
    close: 'Close',
    methods: 'Observations and methods',
    sources: 'Data sources and licenses',
    software: 'Software',
    softwareText: 'Source code and third-party software licenses:',
    repository: 'GitHub repository',
    notices: 'Third-party notices',
    methodItems: [
      [
        'Violent Crime Atlas',
        'The default map uses the latest comparable year for each area, shown in its result. A fixed 2022 view is also available. Global colours show intentional homicide victims per 100,000. Regional rates use local populations from the same period or the published statistical series. Missing and disputed areas are marked separately. The U.S. view shows counties and county equivalents. Homicide figures identify police records, death registrations or model estimates. Violent crime uses the FBI’s four-offence definition.',
      ],
      [
        'Other Side',
        'The antipode is computed locally with spherical geometry. Solid pieces near the endpoints hug the surface; the dashed line denotes a section through the opaque Earth. Nearest cities are compared only within the bundled GeoNames major-city snapshot; they are not nearest settlements or administrative areas.',
      ],
      [
        'Surname Atlas',
        'A community snapshot of common surnames, not a unified official ranking. Rank one is shown where a numeric rank exists; some countries are manually compiled and not individually verified. Chinese forms, native-script spellings and two spelling corrections are reviewed by Mundus.',
      ],
      [
        'Sunline',
        'Solar position and the terminator use NOAA/Meeus-style approximations, for education only — not for navigation, aviation or legal time.',
      ],
      [
        'Border Hop',
        'Each country or territory is split into its separate land parts in the high-detail Mundus boundaries (Natural Earth); two parts border each other only when they share a stretch of boundary, not a single point. Exclaves and overseas territories cannot be used to reach the mainland: French Guiana makes France a neighbour of Brazil but does not join South America to Europe. Two borders the simplified geometry loses, China–Macao and Botswana–Zambia, are added after review; DR Congo and Tanzania, which meet only in Lake Tanganyika, do not count as neighbours; also counted are seven reviewed sea bridges and tunnels; ferries are excluded. Only crossings between countries or territories are counted. Results describe land connection in the boundary view, not open crossings, visas or actual passage.',
      ],
      [
        'Urban Proximity',
        'Uses 2025 populations from the GHSL Urban Centre Database (R2024A). The hierarchical proximity distance is the great-circle distance from a city of at least one million people to the nearest urban centre with at least α times its population; a higher α raises the bar, and the distance grows in steps. One city reflects geometry and population only. Global regions compare centres with at least 100,000 people using travel time − k × log₁₀(population): each tenfold population increase subtracts k hours. MAP 2019 estimated friction and a roughly 4 km grid produce offline results by level; colour distinguishes owners and brightness reflects GHS-POP 2020 population density. The sole display resolution samples at roughly 15 km; computation remains at 1/30°, with unchanged centre thresholds and parents. This owner decision of 2026-10-12 replaces proposal D5’s 1/30° display; higher display resolution requires separate approval. Paths follow Natural Earth control boundaries and public open-border rules; drawing follows Mundus’s China view. Hatching hides disputed ownership, ferries are excluded and the coarse grid can join waterways of roughly 7 km. Centre switch thresholds describe the centre cell, not the disappearance of an entire urban area. Neighbouring cities can merge into one GHSL centre. This is a transparent thought experiment, not a measurement of commuting, healthcare, actual jurisdiction or economic ties.',
      ],
      [
        'Reshaped Earth',
        `The method uses 2020 population, ${HAS_GDP ? 'PPP GDP, ' : ''}fossil-fuel and cement CO₂ emissions, and night-light snapshots for an offline Gastner–Seguy–More (2018) contiguous area cartogram on a cylindrical equal-area grid. Country values are aggregated against the Mundus country raster, following Mundus country boundaries. Oceans, Antarctica and missing units receive mean density; real zero values use a display floor of 1% of mean density. Hatching marks excess area the continuous reshaping could not remove; the solid core represents the country's share of the measure. ${HAS_GDP ? 'GDP is a modelled downscaled estimate in 2021 international dollars; ' : ''}night lights are a relative brightness index with sensor saturation.`,
      ],
      [
        'True Size',
        'Country outlines come from Natural Earth 1:110m. Each outline turns about the polar axis to shift longitude, then slides along the meridian to the selected point; turning as a whole keeps shape and area. The centre of the country’s largest landmass sits on the selected point. Area is measured on the sphere from the simplified outline and differs from official figures. “Web map enlargement” is the outline’s area on a Web Mercator map divided by its true area; the map stops at about 85° north and south.',
      ],
      [
        'People in a Circle',
        "The GHS-POP 2020 30-arcsecond population grid is summed by pixel centre into 0.25° cells (about 28 km at the equator). The browser accumulates people by great-circle distance, kilometre by kilometre, to find the radius around the selected place that holds half the world's population; the slider sets any other radius. Cells count wholly inside or outside by their centre, so radii below about 200 km are only rough. The smallest half-world circle comes from an offline search of the same grid (a 2° screen refined at 0.25° and 0.05°) and holds only for this grid. Population figures are modelled estimates, not census counts.",
      ],
      [
        'Literal Names',
        'What each country’s name literally says, written record by record by Mundus. English etymologies are checked against the country-name etymology entries of the discontinued CIA World Factbook (public domain), and every departure or addition lists its sources. Etymologies often compete: the globe shows the most common reading, marks disputed ones with a question mark and leaves unknown meanings blank. Chinese names are classed as transliterated, translated, mixed, native or abbreviated.',
      ],
      [
        'Climate Twins',
        'Köppen-Geiger classes come from the Beck et al. (2023) map of the 1991–2020 climate average, used unchanged on its 0.1° grid; the map is coloured only on Natural Earth land, with the dataset’s legend colours. A point or city on a water cell takes the nearest land cell within two cells. Same-latitude and distant same-climate cities are compared only within the GeoNames major-city snapshot, ordered by population, with one city per climate on the same latitude and one per country among distant twins. These are average climate types, not weather or any single year.',
      ],
    ] as const,
    credits: [
      {
        name: 'Natural Earth',
        use: 'Country borders, the vector globe and the True Size outlines. Boundaries follow the Natural Earth China point-of-view layer, with Taiwan shown separately. Map boundaries are not a legal statement on territorial status.',
        notice: 'Made with Natural Earth · public domain data',
        links: [
          { label: 'Source', href: 'https://www.naturalearthdata.com/' },
          {
            label: 'Terms of use',
            href: 'https://www.naturalearthdata.com/about/terms-of-use/',
          },
        ],
      },
      {
        name: 'GeoNames',
        use: 'City search and nearest major cities',
        notice:
          'Contains GeoNames data, licensed under CC BY 4.0, provided without warranty.',
        links: [
          { label: 'Source', href: 'https://www.geonames.org/' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Common surname data',
        use: 'Surname Atlas',
        notice:
          'Popular Names by Country v1.2 (CC0, from Wikipedia surname lists, CC BY-SA 4.0); Statistics Sweden 2012 name statistics; Iranian surname frequency sample (Apache-2.0); Pulse Nigeria list of common African surnames.',
        links: [
          {
            label: 'Dataset',
            href: 'https://github.com/sigpwned/popular-names-by-country-dataset/tree/v1.2',
          },
          {
            label: 'Wikipedia lists',
            href: 'https://en.wikipedia.org/wiki/Lists_of_most_common_surnames',
          },
          {
            label: 'Iranian sample',
            href: 'https://github.com/farbodbj/iranian-surname-frequencies',
          },
          {
            label: 'Pulse Nigeria',
            href: 'https://www.pulse.ng/story/these-are-the-most-common-surnames-in-every-african-country-2024121210174957832',
          },
        ],
      },
      {
        name: 'GHSL Urban Centre Database',
        use: 'Urban Proximity',
        notice: `${urbanIsolationManifest.attribution} · CC BY 4.0`,
        links: [
          {
            label: 'Dataset page',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_ucdb_2024.php',
          },
          { label: 'GHSL · CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Malaria Atlas Project · OpenStreetMap',
        use: 'Global regions travel-time model',
        notice:
          'MAP 2019 Global Motorized Friction Surface · Weiss et al. (2020) · CC BY 4.0. Road inputs include © OpenStreetMap contributors (ODbL); only calculated results are distributed, not the friction raster.',
        links: [
          {
            label: 'MAP data and methods',
            href: 'https://malariaatlas.org/research-project/accessibility-to-cities/',
          },
          { label: 'Paper', href: 'https://doi.org/10.1038/s41591-020-1059-1' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
          {
            label: 'OpenStreetMap attribution and terms',
            href: 'https://www.openstreetmap.org/copyright',
          },
        ],
      },
      {
        name: 'GHS-POP R2023A · 2020',
        use: 'Global regions population-density brightness',
        notice:
          'European Commission, Joint Research Centre · GHS-POP R2023A V1.0 · CC BY 4.0. Controls display brightness only; it never affects city competition scores.',
        links: [
          {
            label: 'Dataset page',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'GHS-POP R2023A',
        use: 'Reshaped Earth and People in a Circle · 2020 population',
        notice:
          'European Commission, Joint Research Centre (JRC), GHS-POP R2023A V1-0 · CC BY 4.0. Population is modelled.',
        links: [
          {
            label: 'Dataset',
            href: 'https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Kummu et al. GDP v4',
        use: 'Reshaped Earth · 2020 PPP GDP',
        notice:
          'Kummu et al., global downscaled GDP grids v4 · CC BY 4.0. PPP estimates in 2021 international dollars, not local currency or nominal GDP.',
        links: [
          { label: 'Dataset', href: 'https://zenodo.org/records/18429133' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'GCP-GridFED v2025.1',
        use: 'Reshaped Earth · 2020 CO₂ emissions',
        notice:
          'Jones et al., GCP-GridFED v2025.1 · CC BY 4.0. Annual sum of monthly oil, coal, gas and cement-calcination emissions; international aviation/shipping bunkers and cement-carbonation uptake are excluded. Some offshore emissions are not assigned to land units.',
        links: [
          { label: 'Dataset', href: 'https://zenodo.org/records/17467681' },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'Harmonized DMSP–VIIRS NTL v10',
        use: 'Reshaped Earth · 2020 night lights',
        notice:
          'Li, Zhou, Zhao & Zhao, harmonized DMSP–VIIRS night lights v10 · CC BY 4.0. DN 0–63 is a relative brightness index with sensor saturation, not physical radiance.',
        links: [
          {
            label: 'Dataset',
            href: 'https://figshare.com/articles/dataset/9828827/10',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
      {
        name: 'CIA World Factbook · factbook.json',
        use: 'Literal Names · etymology backbone',
        notice:
          'The CIA World Factbook is a US government work in the public domain, read at a pinned version of the factbook.json mirror (CC0). Literal meanings and notes are rewritten by Mundus and do not represent the CIA.',
        links: [
          {
            label: 'Mirror',
            href: 'https://github.com/factbook/factbook.json',
          },
          {
            label: 'CC0',
            href: 'https://creativecommons.org/publicdomain/zero/1.0/',
          },
        ],
      },
      {
        name: 'Violent crime statistics and observation years',
        use: 'National and regional statistics and boundaries',
        notice:
          'Each source lists its year, publisher, definition and terms. National figures include WHO homicide mortality estimates (CC BY 4.0).',
        links: [
          {
            label: 'Sources, boundaries and licences',
            href: './data/crime/SOURCES.txt',
          },
        ],
      },
      {
        name: 'Köppen-Geiger (Beck et al. 2023)',
        use: 'Climate Twins',
        notice:
          'Beck, H.E. et al. (2023), High-resolution (1 km) Köppen-Geiger maps for 1901–2099 based on constrained CMIP6 projections, Scientific Data 10, 724 · dataset version 2 · CC BY 4.0.',
        links: [
          {
            label: 'Dataset',
            href: 'https://doi.org/10.6084/m9.figshare.21789074',
          },
          {
            label: 'Paper',
            href: 'https://doi.org/10.1038/s41597-023-02549-6',
          },
          { label: 'CC BY 4.0', href: CC_BY_4 },
        ],
      },
    ] satisfies readonly Credit[],
  },
} as const;

/** Methods, data sources, licenses and software credits in one place. */
export function AboutDialog({
  locale,
  onClose,
}: {
  locale: Locale;
  onClose: () => void;
}) {
  const copy = COPY[locale];
  return (
    <Dialog
      titleId="about-title"
      title={copy.title}
      description={copy.description}
      closeLabel={copy.close}
      onClose={onClose}
      wide
    >
      <section className={styles.section} aria-labelledby="about-methods">
        <h3 id="about-methods">{copy.methods}</h3>
        <dl className={styles.methods}>
          {copy.methodItems.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {text}
                {name === '变形地球' || name === 'Reshaped Earth'
                  ? ` ${messages[locale].reshapedColorAbout}`
                  : ''}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={styles.section} aria-labelledby="about-sources">
        <h3 id="about-sources">{copy.sources}</h3>
        <ul className={styles.credits}>
          {copy.credits
            .filter(
              (credit) => HAS_GDP || credit.name !== 'Kummu et al. GDP v4',
            )
            .map((credit) => (
              <li key={credit.name}>
                <div className={styles.creditHeading}>
                  <strong>{credit.name}</strong>
                  <span>{credit.use}</span>
                </div>
                <p>{credit.notice}</p>
                <p className={styles.links}>
                  {credit.links.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {link.label} ↗
                    </a>
                  ))}
                </p>
              </li>
            ))}
        </ul>
      </section>
      <section className={styles.section} aria-labelledby="about-software">
        <h3 id="about-software">{copy.software}</h3>
        <p className={styles.links}>
          <span>{copy.softwareText}</span>
          <a
            href="https://github.com/0mn1si2i5/Mundus"
            target="_blank"
            rel="noreferrer"
          >
            {copy.repository} ↗
          </a>
          <a href="./THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer">
            {copy.notices} ↗
          </a>
        </p>
      </section>
    </Dialog>
  );
}

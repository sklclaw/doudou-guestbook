// Xinchang Ancient Town places data — 8 stops
import { placeContent } from './stop-content.js';

const originalPlaces = [
  {
    id: 'hongfu', number: '01', name: '洪福桥', short: '洪福桥', english: 'HONGFU BRIDGE',
    category: '古桥 · 入口', position: [4.0, 2, 59.4], icon: 'landmark', address: '新场镇新场大街东段 · 东大街上',
    lead: '一座石拱桥，带你走进时光。',
    description: '从古镇东入口入镇，洪福桥是最先遇到的古桥。单孔石拱、青石桥面与两侧桥耳，是江南水乡古桥的典型形制。',
    content: placeContent.hongfu,
    source: 'https://baike.baidu.com/item/洪福桥（浦东新区新场镇）', sourceLabel: '查看洪福桥资料', next: 'dongyue',
  },
  {
    id: 'dongyue', number: '02', name: '东岳观', short: '东岳观', english: 'DONGYUE TEMPLE',
    category: '明代道观 · 30 分钟', icon: 'landmark', address: '新场镇新场大街 156 号', position: [-81.6, 3, 78.8],
    lead: '明代始建，檐下听风。',
    description: '东岳观现存建筑主要为明代创建、清代重修的道教宫观。山门、正殿与两厢房围合院落，淡红外墙、琉璃瓦顶和飞檐翘角是它的辨识特征。',
    content: placeContent.dongyue,
    source: 'https://baike.baidu.com/item/新场东岳观', sourceLabel: '查看东岳观资料', next: 'zheng',
  },
  {
    id: 'zheng', number: '03', name: '郑氏宅第', short: '郑氏宅第', english: 'ZHENG FAMILY MANSION',
    category: '院落民居 · 20 分钟', icon: 'landmark', address: '新场镇新场大街西段', position: [258.5, 3, 63.9],
    lead: '四进院落，跨河而园。',
    description: '新场郑氏宅第由多座郑姓宅院组成，现存建筑呈现明清至民国时期的院落叠加特征。模型取四进院落、天井、厢房与临河花园的典型格局作示意。',
    content: placeContent.zheng,
    source: 'https://baike.baidu.com/item/郑氏宅第（浦东新区新场镇）', sourceLabel: '查看宅第资料', next: 'xinlong',
  },
  {
    id: 'xinlong', number: '04', name: '信隆典当', short: '信隆典当', english: 'XINLONG PAWNSHOP',
    category: '清代典当 · 15 分钟', icon: 'landmark', address: '新场镇新场大街 104 号', position: [148.6, 2, 74.3],
    lead: '一堵高墙后面，藏着旧时银钱故事。',
    description: '信隆典当始建于清光绪年间，是当时新场最大的典当行。建筑现存三进院落，前一进为大厅，后两进为楼房，雕梁画栋与前后仪门保存较完整。',
    content: placeContent.xinlong,
    source: 'https://baike.baidu.com/item/新场古镇信隆典当', sourceLabel: '查看典当资料', next: 'diyilou',
  },
  {
    id: 'diyilou', number: '05', name: '第一楼', short: '第一楼', english: 'THE FIRST TOWER',
    category: '历史地标 · 10 分钟', icon: 'landmark', address: '新场镇新场大街中段', position: [48.2, 4, 63.8],
    lead: '名为第一楼，是整条街的地标。',
    description: '第一楼始建于清同治年间，20 世纪 20 年代翻建为三层临河骑楼式建筑。底层沿河收进形成廊道，二三层设连排玻璃窗，西侧歇山顶与东侧硬山观音兜形成鲜明对照。',
    content: placeContent.diyilou,
    source: 'https://baike.baidu.com/item/新场古镇第一楼', sourceLabel: '查看第一楼资料', next: 'luogu',
  },
  {
    id: 'luogu', number: '06', name: '中国锣鼓书艺术馆', short: '锣鼓书艺术馆', english: 'LUOGU STORYTELLING',
    category: '非遗展览 · 25 分钟', icon: 'book-open', address: '新场镇新场大街 145 号', position: [8.4, 2, 109.0],
    lead: '一面锣、一面鼓，唱说浦东。',
    description: '锣鼓书古称太保书，发祥于浦东沿海。表演者边击锣、鼓、钹边唱说因果，2006 年被列入第一批国家级非物质文化遗产名录。艺术馆让这门地方曲艺有了固定的展示与传承空间。',
    content: placeContent.luogu,
    source: 'https://www.thepaper.cn/newsDetail_forward_15292328', sourceLabel: '查看锣鼓书艺术馆资料', next: 'museum',
  },
  {
    id: 'museum', number: '07', name: '新场历史文化陈列馆', short: '陈列馆', english: 'XINCHANG HISTORY MUSEUM',
    category: '文化展览 · 30 分钟', icon: 'book-open', address: '新场镇新场大街 140 号', position: [188.1, 3, 114.0],
    lead: '镇史千载，一馆收之。',
    description: '新场历史文化陈列馆馆舍原为清光绪年间建造的信隆典当，2006 年修缮布展后开放。本路线将同一建筑的外观与展览分为两站，模型以三进院落和两层后楼作示意。',
    content: placeContent.museum,
    source: 'https://baike.baidu.com/item/新场古镇历史文化陈列馆', sourceLabel: '查看陈列馆资料', next: 'finish',
  },
  {
    id: 'finish', number: '08', name: '在南来桥收尾', short: '南来桥', english: 'NANLAI BRIDGE · END OF THE WALK',
    category: '行程收尾', icon: 'map-pin', address: '新场镇南大街上', position: [260, 2, -80],
    lead: '一座桥收尾，散步继续。',
    description: '沿新场大街走到西端，转向南来到南来桥。从这座古桥望向镇内河道，今日走过的桥、庙、宅与茶楼，都还在光影里。新场古镇还有很多未走的巷弄，下次再来。',
    content: `<div class="small-heading">接下来，怎么走</div><ul class="reading-list"><li>本路线在新场大街西端结束；从南来桥原路返回或向镇北新奉公路延伸。</li><li>可从新场地铁站（16 号线）返回市区，约 1.5–2 公里，预留 20–30 分钟。</li><li>古镇内另有洪福桥、南山寺等未入本路线；探索时间单独预留。</li></ul><p class="detail-note">红线沿公开路网中心线绘制，不是实时人行导航。建筑开放状态以现场公告为准。</p>`,
    source: 'https://www.exploreshanghai.com/metro/pedia/station/xinchang/', sourceLabel: '查看新场站交通信息',
  },
];

const note='<p class="detail-note">建筑高度、背面与细节为风格化推定。地标落位为近似示意，现场请按门牌寻找。</p>';
const added = [
 {id:'hongfu-detail',name:'洪福桥',short:'洪福桥',english:'HONGFU BRIDGE',category:'古桥 · 入口',icon:'landmark',address:'新场镇新场大街东段',lead:'一座石拱桥，带你走进时光。',description:'从古镇东入口入镇，洪福桥是最先遇到的古桥。单孔石拱、青石桥面与两侧桥耳，是江南水乡古桥的典型形制。',content:'<div class="editorial-quote">一桥入镇，<br>石板还是旧的颜色。<span>A BRIDGE INTO TIME</span></div><ul class="reading-list"><li>走上桥面时留意桥耳与桥拱弧度。</li><li>东面可远眺河道对岸的民居屋顶。</li></ul>'+note,source:'https://baike.baidu.com/item/洪福桥（浦东新区新场镇）',sourceLabel:'查看洪福桥资料'},
 {id:'dongyue-detail',name:'东岳观',short:'东岳观',english:'DONGYUE TEMPLE',category:'道教古观 · 30 分钟',icon:'landmark',address:'新场镇新场大街 156 号',lead:'明代始建，檐下听风。',description:'东岳观现存建筑主要为明代创建、清代重修的道教宫观，淡红外墙与琉璃瓦顶是其特征。',content:'<div class="editorial-quote">千年道观，<br>檐角还在听风声。<span>THOUSAND YEARS OF QUIET</span></div><ul class="reading-list"><li>山门至大殿的建筑序列保留完整。</li><li>大殿内供奉东岳大帝，开放时间可咨询现场。</li></ul>'+note,source:'https://baike.baidu.com/item/新场东岳观',sourceLabel:'查看东岳观资料'},
 {id:'zheng-detail',name:'郑氏宅第',short:'郑氏宅第',english:'ZHENG FAMILY MANSION',category:'明代民居 · 20 分钟',icon:'landmark',address:'新场镇新场大街西段',lead:'四进院落，跨河而园。',description:'新场郑氏宅第由多座郑姓宅院组成，模型取四进院落、天井与临河花园的典型格局作示意。',content:'<div class="editorial-quote">四进院落，<br>天井里的天还是旧的。<span>MING COURTYARD</span></div><ul class="reading-list"><li>看天井四水归一的水脉。</li><li>观察木构梁架与砖雕细节。</li></ul>'+note,source:'https://baike.baidu.com/item/郑氏宅第（浦东新区新场镇）',sourceLabel:'查看宅第资料'},
 {id:'xinlong-detail',name:'信隆典当',short:'信隆典当',english:'XINLONG PAWNSHOP',category:'近代商业 · 15 分钟',icon:'landmark',address:'新场镇新场大街 104 号',lead:'一堵高墙后面，藏着旧时银钱故事。',description:'信隆典当始建于清光绪年间，现存三进院落，前一进为大厅，后两进为楼房。',content:'<div class="editorial-quote">高墙之内，<br>银钱的来往写在了石头上。<span>PAWNSHOP QUIET</span></div><ul class="reading-list"><li>看砖雕门楼上的吉祥图案。</li><li>留意高墙与普通民居的尺度对比。</li></ul>'+note,source:'https://baike.baidu.com/item/新场古镇信隆典当',sourceLabel:'查看典当资料'},
 {id:'diyilou-detail',name:'第一楼',short:'第一楼',english:'THE FIRST TOWER',category:'历史地标 · 10 分钟',icon:'landmark',address:'新场镇新场大街中段',lead:'名为第一楼，是整条街的地标。',description:'清代建筑以三层楼阁式立面和东西合璧的风格著称。底层砖券、二三层木构出挑，在古镇的天际线里格外醒目。',content:'<div class="editorial-quote">街心高楼，<br>在平屋顶的镇子里鹤立。<span>TOWER OVER THE TOWN</span></div><ul class="reading-list"><li>从街对面仰视，感受楼阁挑檐的线条。</li><li>附近可远眺洪福桥方向。</li></ul>'+note,source:'https://baike.baidu.com/item/新场古镇第一楼',sourceLabel:'查看第一楼资料'},
 {id:'luogu-detail',name:'中国锣鼓书艺术馆',short:'锣鼓书艺术馆',english:'LUOGU STORYTELLING',category:'非遗展览 · 25 分钟',icon:'book-open',address:'新场镇新场大街 145 号',lead:'一面锣、一面鼓，唱说浦东。',description:'锣鼓书古称太保书，发祥于浦东沿海。表演者边击锣、鼓、钹边唱说因果，2006 年被列入第一批国家级非物质文化遗产名录。',content:'<div class="editorial-quote">锣鼓一响，<br>浦东的故事开场。<span>STORIES IN RHYTHM</span></div><ul class="reading-list"><li>留意镗锣、书鼓与书钹的配合。</li><li>表演以浦东方言与地方叙事为特色。</li></ul>'+note,source:'https://www.thepaper.cn/newsDetail_forward_15292328',sourceLabel:'查看锣鼓书艺术馆资料'},
 {id:'museum-detail',name:'新场历史文化陈列馆',short:'陈列馆',english:'XINCHANG HISTORY MUSEUM',category:'文化展览 · 30 分钟',icon:'book-open',address:'新场镇新场大街 140 号',lead:'镇史千载，一馆收之。',description:'陈列馆馆舍原为信隆典当，2006 年修缮布展后开放；本路线将同一建筑的外观与展览分为两站。',content:'<div class="editorial-quote">千年镇史，<br>浓缩在一个个展柜里。<span>MILLENNIA IN GLASS</span></div><ul class="reading-list"><li>盐场复原展区值得一看。</li><li>模型沙盘展示了古镇格局变化。</li></ul>'+note,source:'https://baike.baidu.com/item/新场古镇历史文化陈列馆',sourceLabel:'查看陈列馆资料'},
];
const byId=Object.fromEntries([...originalPlaces,...added].map(p=>[p.id,p]));
const order=['hongfu','dongyue','zheng','xinlong','diyilou','luogu','museum','finish'];
export const places=order.map((id,i)=>({...byId[id],number:String(i+1).padStart(2,'0'),next:order[i+1]||null,previous:order[i-1]||null}));

export const arrivalGuide = `<div class="arrival-entry"><strong>地铁到达</strong><span class="metro-lines">16 号线 · 新场站 2 号口</span><p>出站后沿新奉公路向北步行约 15–20 分钟到古镇东入口，或换乘公交新场 1 路/2 路到新场汽车站，约 5 分钟。</p><a href="https://www.exploreshanghai.com/metro/pedia/station/xinchang/" target="_blank" rel="noopener">查看新场站资料 ↗</a></div><div class="arrival-entry"><strong>自驾到达</strong><span class="metro-lines">S2 沪南公路出口 · 新场古镇停车场</span><p>古镇西端设有公共停车场；周末与节假日车位紧张，建议早到。</p></div><div class="arrival-entry"><strong>古镇开放</strong><span class="metro-lines">全天开放 · 不收门票</span><p>古镇街区全天开放；内部陈列馆、茶楼等各设开放时间，请留意现场公告。</p></div><p class="detail-note">步行时间为编辑估计，具体以当日路况为准。公交与自驾信息仅供参考。</p>`;

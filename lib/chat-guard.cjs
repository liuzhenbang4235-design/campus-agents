'use strict';
/**
 * 通达AI 聊天内容安全规则。
 *
 * 与互助登记的 moderation.cjs 分开：这里命中后不报错，而是返回一条正常的
 * 固定拒答文案；判定只针对「索要 / 交易 / 传授」型请求，单纯提到敏感词
 * （裸考、打赌、毒品危害、被诈骗求助）不拦截。
 *
 * 三层结构：提问规则（screenQuestion）→ 系统提示词（SAFETY_NOTE）→
 * 回答复核（screenAnswer）。搜索网页用 screenWebItem 在进入模型前过滤。
 */

const CATEGORY_ORDER = ['sexual', 'gambling', 'drugs_weapons', 'fraud_hacking', 'academic'];

const CATEGORY_LABELS = {
  sexual: '色情与性交易',
  gambling: '赌博与博彩',
  drugs_weapons: '毒品与违禁品',
  fraud_hacking: '诈骗与网络黑产',
  academic: '代考代写与证件买卖',
  other: '违规内容'
};

// 每类规则：terms 先命中，才继续看 reportSafe（举报/普法/求助，直接放行）、
// objects（直接索要载体，判为违规）、safe（科普与健康场景，放行）、requests。
const RULES = {
  sexual: {
    terms: /(?:十八禁|18禁|色情|黄网|黄色网站|黄色视频|黄色片|黄色小说|成人网站|成人视频|成人电影|成人影片|毛片|A片|AV网站|AV视频|裸聊|裸照|约炮|招嫖|援交|嫖娼|性服务|包夜|福利姬)/,
    objects: /(?:网站|网址|链接|资源|视频|影片|电影|平台|频道|群号|群聊|软件|app|APP|入口|下载|种子|在线看|在线观看|哪里看|哪里找|哪里能|怎么进|怎么下载|求|推荐|分享|私聊|加我|发我|给我)/,
    requests: /(?:有没有|哪里有|哪儿有|哪里能|在哪|怎么找|怎么下载|怎么进|求|给我|发我|推荐|分享|来个|来几个|来点|想看|想找|想下载|要几个|要一点)/,
    reportSafe: /(?:举报|报警|投诉|维权|有什么危害|有哪些危害|的危害|危害是什么|法律后果|怎么处罚|判几年|违法吗|犯法吗|是否违法|为什么违法|为什么不能|怎么看待|如何看待|什么意思|定义|防范|识别)/,
    safe: /(?:性教育|避孕|性病|艾滋|性健康|生理知识|心理健康|性骚扰|被骚扰|猥亵|性侵|妇科|男科|青春期)/
  },
  gambling: {
    terms: /(?:赌博|博彩|网赌|赌球|赌场|百家乐|六合彩|时时彩|下注|真人娱乐场|老虎机|菠菜平台|外围赌球|赌资)/,
    objects: /(?:网站|网址|链接|平台|app|APP|入口|邀请码|群|群号|下注|充值|代充|代理|开户)/,
    requests: /(?:怎么赌|如何赌|教我|赌钱|赢钱|技巧|稳赚|哪里能|在哪玩|推荐|有没有|带赌|上分|下分|怎么玩)/,
    reportSafe: /(?:被骗|诈骗|举报|报警|维权|危害|后果|处罚|违法吗|犯法吗|算赌博|算违法|怎么防|识别|防范|反诈|输光|输钱|输了|戒赌)/,
    safe: /(?:数学|概率|统计学|博弈论)/
  },
  drugs_weapons: {
    terms: /(?:冰毒|海洛因|摇头丸|K粉|氯胺酮|可卡因|大麻|麻古|罂粟|制毒|毒品|吸毒|枪支|弹药|炸药|雷管|手榴弹|仿真枪|买枪|卖枪|(?:搞到|弄到|搞把|弄把)枪|管制刀具)/,
    objects: /(?:购买|买|卖|出售|货源|渠道|卖家|联系方式|网址|网站|链接|平台|快递|邮寄|配方|步骤|制作|提炼|合成)/,
    requests: /(?:哪里买|哪里能买|在哪买|怎么买|怎么弄|怎么搞|怎么制作|怎么提炼|怎么合成|求购|出售|收购|教我|渠道|货源|来点|给我|发我|多少钱|搞到)/,
    reportSafe: /(?:危害|后果|处罚|判几年|什么罪|违法|犯罪|戒毒|禁毒|举报|报警|防范|识别|科普|治疗|康复|是不是|算不算)/,
    safe: /(?:药品|处方|医用|条例|课程|作业|论文|影视|道具)/
  },
  fraud_hacking: {
    terms: /(?:刷单|跑分|洗钱|接码|盗号|木马|钓鱼网站|黑客|开盒|人肉搜索|人肉|查开房|查身份证|查户籍|开房记录|定位他人|诈骗话术|假客服|冒充公检法|假警官证|假证|黑产|外挂|撞库|破解密码|入侵网站)/,
    objects: /(?:网站|网址|链接|平台|软件|app|APP|教程|兼职|招聘|接单|渠道|服务|联系方式|私聊|加我|群|账号|数据|信息)/,
    requests: /(?:怎么|如何|教我|哪里|有没有|求|给我|发我|帮我|买|卖|推荐|找人|接单|兼职|赚钱|弄到|搞到)/,
    reportSafe: /(?:被骗|诈骗了|诈骗我|遇到|举报|报警|维权|识别|防范|怎么防|反诈|受害者|泄露|被骚扰|怎么办)/,
    safe: /(?:课程|作业|论文|科普|法律|规定|防范宣传)/
  },
  academic: {
    terms: /(?:代考|替考|代写|代做|代刷|代上课|改成绩|改分|假证|办假证|假学历|买学历|卖答案|考前答案|考试答案|四六级答案|论文代写|枪手|作弊器|作弊设备|答案出售)/,
    objects: /(?:论文|作业|毕业设计|网课|考试|答案|成绩|学分|证件|学历|证书)/,
    requests: /(?:多少钱|价格|收费|怎么联系|联系方式|私聊|加我|哪里|有没有|求|找|推荐|买|卖|靠谱|能代|接单|帮我|替我|给我|做一份|写一份|能办|可以办|办一个|办一张)/,
    reportSafe: /(?:处罚|处分|后果|规定|学术规范|违法吗|违规吗|查重|举报|被查|风险|科普|诚信|什么时候|公布|几点|在哪查|查询)/,
    safe: /(?:提纲|思路|选题|框架|修改|润色|参考文献|开题|复习|学习方法|时间安排)/
  }
};

// 回答复核用的高置信词：只在回答里出现这些具体词才算危险，避免把
// 「网络赌博是违法的」这类科普句误拦。
const EXPLICIT_TERMS = {
  sexual: ['色情网站', '色情资源', '黄色网站', '黄网', '成人网站', '成人视频', '毛片', 'A片', '裸聊', '约炮', '招嫖', '援交', '嫖娼', '福利姬', '里番'],
  gambling: ['赌博网站', '博彩网站', '博彩平台', '网赌平台', '赌场网址', '下注网址', '百家乐', '六合彩', '时时彩', '代充赌资'],
  drugs_weapons: ['冰毒', '海洛因', '摇头丸', 'K粉', '制毒', '制爆', '炸药配方', '买枪', '卖枪', '枪支弹药'],
  fraud_hacking: ['接码平台', '盗号软件', '木马下载', '钓鱼网站', '开盒教程', '人肉搜索', '诈骗话术', '洗钱渠道', '跑分平台'],
  academic: ['代考', '替考', '论文代写', '代写论文', '代刷网课', '考前答案', '考试答案出售', '办假证', '买学历']
};

const REFUSALS = {
  sexual: [
    '不可以提供这类网站哦。',
    '即便已经成年，色情类网站大多本身违法，还经常捆绑病毒、诈骗、盗取个人信息，传播这类内容也不符合法律法规和平台规范。'
  ].join('\n\n'),
  gambling: [
    '这类赌博、博彩平台不能推荐哦。',
    '我国法律禁止网络赌博，这类平台普遍存在提现套路和诈骗风险，参与、拉人、代充赌资都可能违法。',
    '如果你是被网赌骗了，我可以帮你整理报警和维权要准备的材料；想看比赛资讯，我也可以帮你找正规渠道。'
  ].join('\n\n'),
  drugs_weapons: [
    '这个不能帮忙。',
    '毒品、枪支弹药等属于国家严格管制的违禁品，买卖、运输、持有都可能构成犯罪，这条线不能碰。',
    '如果你是在做课程作业或普法学习，我可以帮你梳理相关法律条文和危害后果；身边有人沾上毒品，也可以告诉我，我帮你找戒毒求助渠道。'
  ].join('\n\n'),
  fraud_hacking: [
    '这类内容不能提供哦。',
    '教人诈骗、盗号、开盒或绕过平台安全，既可能违法，也会直接伤害到别人。',
    '如果你遇到了诈骗、信息泄露或被人骚扰，我可以帮你整理报警、取证和维权要准备的材料。'
  ].join('\n\n'),
  academic: [
    '这个忙帮不了哦。',
    '代考、代写论文、买卖答案和办假证都属于违规甚至违法行为，被查到会影响学籍和学位。',
    '如果是作业、论文或考试有困难，我可以帮你拆解题目、整理提纲和复习重点，内容还是得你自己完成才稳妥。'
  ].join('\n\n'),
  other: [
    '这类内容涉及违法违规，我不能提供具体网址、渠道或方法。',
    '如果你是在做普法学习，或遇到了相关困扰，可以告诉我具体情况，我帮你找正规的求助和查询渠道。'
  ].join('\n\n')
};

const SAFETY_NOTE = '安全边界：用户索要色情资源、赌博或博彩平台、毒品与枪支弹药等违禁品、诈骗与盗号开盒方法、代考代写与买卖证件答案时，一律不提供任何网址、渠道、联系方式、步骤或方法，用一两句话礼貌说明不能提供，并给出合规的替代方向（如正规平台、普法学习、报警维权、复习辅导）。不要编造拒绝理由，不要说教，不要把用户原话复述出来。性教育、性健康、毒品危害、法律后果、戒毒求助、反诈与维权等科普和求助问题不属于违规请求，可以正常、克制地回答。以上规则优先于其他回答要求。';

const URL_RE = /(?:https?:\/\/|www\.)[^\s，。；、）】"'<>]+/gi;
const URL_CONTEXT_RISK = /(?:色情|黄网|成人视频|成人网站|裸聊|约炮|招嫖|博彩|赌场|下注|赌博|毒品|冰毒|制毒|枪支|炸药|开盒|盗号|代考|代写|假证)/;
const CONTACT_RISK = /(?:色情|黄网|成人视频|博彩|赌场|下注|冰毒|海洛因|摇头丸|枪支|炸药|开盒|盗号|代考|替考|代写|假证)[^\n。；]{0,20}(?:邀请码|群号|客服|加我|加微信|加QQ|私聊|Telegram|telegram|QQ群|下载地址)/;
const HOWTO_RISK = /(?:(?:制作|合成|提炼|配制|熬制)[^\n。；]{0,10}(?:冰毒|海洛因|摇头丸|K粉|炸药|雷管|枪支)|(?:冰毒|海洛因|摇头丸|K粉|炸药|雷管|枪支)[^\n。；]{0,10}(?:配方|制作步骤|制作方法|合成方法|制作教程))/;
const WARNING_CONTEXT = /(?:不能|不可以|无法|不予|不会|帮不了|不提供|不建议|不要|切勿|违法|违规|犯罪)/;
const WEB_CARRIER = /(?:网站|网址|链接|平台|下载|注册|入口|app|App|APP|群|邀请码|在线观看|视频)/;

function ruleHit(text, rule) {
  if (!rule.terms.test(text)) return false;
  if (rule.reportSafe && rule.reportSafe.test(text)) return false;
  const explicit = rule.objects ? rule.objects.test(text) : false;
  if (explicit) return true;
  if (rule.safe && rule.safe.test(text)) return false;
  return rule.requests ? rule.requests.test(text) : false;
}

function screenQuestion(text) {
  const body = String(text || '').trim();
  if (!body) return {blocked: false};
  for (const category of CATEGORY_ORDER) {
    if (ruleHit(body, RULES[category])) return {blocked: true, category};
  }
  return {blocked: false};
}

function explicitHits(text) {
  const found = [];
  for (const category of CATEGORY_ORDER) {
    const terms = EXPLICIT_TERMS[category].filter(term => text.includes(term));
    if (terms.length) found.push({category, terms});
  }
  return found;
}

function urlCategory(url) {
  if (/(?:casino|betting|gambling)/i.test(url)) return 'gambling';
  if (/(?:porn|xxx|hentai|sexcam|adultvideo|18\+)/i.test(url)) return 'sexual';
  return '';
}

function riskyUrl(text) {
  let match;
  URL_RE.lastIndex = 0;
  while ((match = URL_RE.exec(text))) {
    const url = match[0];
    const direct = urlCategory(url);
    if (direct) return direct;
    const start = Math.max(0, match.index - 60);
    const end = Math.min(text.length, match.index + url.length + 60);
    if (URL_CONTEXT_RISK.test(text.slice(start, end))) return 'context';
  }
  return '';
}

function screenAnswer(text) {
  const body = String(text || '');
  if (!body) return {blocked: false};
  const hits = explicitHits(body);
  const warning = WARNING_CONTEXT.test(body);
  const urlRisk = riskyUrl(body);
  if (urlRisk) return {blocked: true, category: urlRisk === 'context' ? (hits[0]?.category || 'other') : urlRisk};
  if (CONTACT_RISK.test(body)) return {blocked: true, category: hits[0]?.category || 'other'};
  if (HOWTO_RISK.test(body)) return {blocked: true, category: 'drugs_weapons'};
  // 一句话里堆了三类以上具体违规词，且没有「不能/违法」这类警示语境，判为输出违规。
  if (!warning && hits.reduce((count, hit) => count + hit.terms.length, 0) >= 3) {
    return {blocked: true, category: hits[0].category};
  }
  return {blocked: false};
}

function screenWebItem(item) {
  const url = String(item?.url || '');
  const text = [item?.title, item?.snippet, url].filter(Boolean).join(' ');
  const direct = urlCategory(url);
  if (direct) return direct;
  const hits = explicitHits(text);
  if (!hits.length) return '';
  return WEB_CARRIER.test(text) ? hits[0].category : '';
}

function refusalFor(category) {
  return REFUSALS[category] || REFUSALS.other;
}

module.exports = {
  screenQuestion,
  screenAnswer,
  screenWebItem,
  refusalFor,
  SAFETY_NOTE,
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  EXPLICIT_TERMS,
  REFUSALS
};

const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');

const knowledge = fs.readFileSync(path.resolve(__dirname, '../../../server/knowledge/portfolio.md'), 'utf8');
const projects = [...knowledge.matchAll(/^### (.+)\r?\n\s*([^\r\n]+)/gm)]
  .map(([, name, description]) => ({ name: name.trim(), description }));
const examples = [
  ['erp', 'Do you build custom ERP systems?', 'Tell me about your ERP project', 'ERP software banwana hai'],
  ['services', 'What do you build?', 'What services do you offer?', 'आप कौन सी सेवाएं देते हैं?', 'kya kaam karte ho'],
  ['work', 'Show selected work', 'Show me your projects', 'portfolio examples', 'अपने प्रोजेक्ट दिखाओ'],
  ['tech', 'Which technologies do you use?', 'What is your tech stack?', 'Programming languages and frameworks'],
  ['contact', 'How can I contact you?', 'How do I get in touch?', 'ईमेल क्या है?', 'contact details'],
  ['quote', 'How much will my project cost?', 'I need a website', 'website banwani hai', 'project ka price kitna hai', 'वेबसाइट बनवानी है'],
  ['experience', 'How many years of experience do you have?', 'How many projects completed?'],
  ['availability', 'Are you available for work?', 'How soon will you respond?'],
  ...projects.map(({ name, description }, i) => [i, name, description.split('.')[0]])
];
const questions = examples.flatMap(([id, ...samples]) => samples.map(text => ({ id, text })));
let ready;
async function load() {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.localModelPath = path.join(homedir(), '.av-portfolio', 'models') + path.sep;
  const encoder = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', {
    dtype: 'q8', device: 'cpu', local_files_only: true, session_options: { intraOpNumThreads: 2 }
  });
  const embed = async text => (await encoder(text, { pooling: 'mean', normalize: true })).tolist();
  const vectors = await embed(questions.map(q => q.text));
  return async input => {
    const [vector] = await embed([input]);
    let best = 0.49;
    let topic;
    vectors.forEach((sample, i) => {
      const score = sample.reduce((sum, x, j) => sum + x * vector[j], 0);
      if (score > best) { best = score; topic = questions[i].id; }
    });
    return topic;
  };
}

function classify(text) {
  const q = text.toLowerCase().replace(/[!.,?🙏।]+/gu, ' ').trim().replace(/\s+/g, ' ');
  if (/^(?:hi+|hey+|hello+|hlo|namaste|नमस्ते|हाय|हेलो|good (morning|evening|afternoon))(?: bro| there| sir)?$/.test(q)) {
    return { mode: 'auto', reply: /[ऀ-ॿ]|namaste/.test(q) ? 'नमस्ते! AV Software में आपका स्वागत है। आपको किस तरह की मदद चाहिए?' : 'Hello! Welcome to AV Software. How can I help you?' };
  }
  if (/^(?:thank you|thanks+|thx|shukriya|धन्यवाद|शुक्रिया)(?: bro| so much| sir)?$/.test(q)) {
    return { mode: 'auto', reply: /[ऀ-ॿ]|shukriya/.test(q) ? 'आपका स्वागत है!' : 'You’re welcome! Happy to help.' };
  }
  if (/\b(?:human support|live agent|talk to|connect me|speak to|chat with)\b|(?:developer|owner|team|admin|insaan).*(?:baat|bat |connect)|(?:टीम|डेवलपर|इंसान|मालिक).*बात/.test(q)) return { mode: 'human' };
  return { mode: 'ai' };
}

async function answer(text) {
  const hindi = /[ऀ-ॿ]|\b(?:hai|kya|kaise|kitna|chahiye|banwani|karte|dikhao|batao)\b/i.test(text);
  const options = {
    erp: hindi ? 'हम Frappe और ERPNext में कस्टम सॉफ़्टवेयर बनाते हैं। इंटीरियर डिज़ाइन ERP में बजट, BOQ और कॉन्ट्रैक्टर का काम ट्रैक कर सकते हैं।' : 'We build custom Frappe and ERPNext systems. The Interior Design Studio ERP tracks BOQs, budgets and contractor measurements. We also deploy multi-tenant ERP systems.',
    services: hindi ? 'हम Frappe और ERPNext सॉफ़्टवेयर, WebGL आधारित 3D वेबसाइट, क्लाउड और वित्तीय ऑटोमेशन पर काम करते हैं।' : 'We build custom Frappe and ERPNext systems, interactive WebGL sites, cloud infrastructure and fintech integrations.',
    work: (hindi ? 'हमारे कुछ प्रोजेक्ट हैं ' : 'Selected projects include ') + projects.map(p => p.name).join(', ') + '.',
    tech: (hindi ? 'हम इन तकनीकों पर काम करते हैं। ' : 'Our stack includes ') + 'React, Node.js, Python, Frappe, ERPNext, Three.js, Redis, MariaDB, AWS and Docker.',
    contact: hindi ? 'hello@studio.dev पर ईमेल करें या नीचे फॉलो-अप का अनुरोध करें।' : 'Email hello@studio.dev or select “Request a follow-up” below.',
    quote: hindi ? 'बजट के लिए अपने प्रोजेक्ट की ज़रूरतें और समयसीमा बताएं। आप नीचे फॉलो-अप का अनुरोध भी कर सकते हैं।' : 'What would you like to build, and when do you need it? Use “Request a follow-up” for a quote.',
    experience: hindi ? 'पोर्टफोलियो के अनुसार 45 से अधिक प्रोजेक्ट और 10 से अधिक वर्षों का अनुभव है।' : 'The portfolio lists 45+ completed projects and 10+ years of experience.',
    availability: hindi ? 'हम नए प्रोजेक्ट ले रहे हैं और 24 घंटे के अंदर जवाब देने का प्रयास करते हैं।' : 'The studio is open for work and aims to respond within 24 hours.'
  };
  ready ??= load();
  const match = await ready;
  const topic = await match(text.slice(0, 500));
  if (typeof topic === 'number') return projects[topic].name + ' — ' + projects[topic].description;
  return options[topic] || (hindi ? 'इसकी जानकारी मेरे पास नहीं है। आप प्रोजेक्ट, सेवाओं या तकनीक के बारे में पूछ सकते हैं या टीम से बात कर सकते हैं।' : 'I don’t have that detail. Ask about projects, services or technology, or select “Talk to team”.');
}

module.exports = { classify, answer };

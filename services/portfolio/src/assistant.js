const Project = require('./models/Project');
const Blog = require('./models/Blog');

function normalizeTypos(text) {
  return text
    .replace(/\bfarma\b/g, 'pharma')
    .replace(/\bintirior\b|\binterier\b/g, 'interior')
    .replace(/\boptomatik\b/g, 'optomatic')
    .replace(/\bchabot\b|\bchatboot\b/g, 'chat-boot')
    .replace(/\bwebsit\b|\bwebiste\b/g, 'website')
    .replace(/\bprise\b|\bpric\b/g, 'price');
}

async function generateReply(rawMessage = '') {
  const msg = normalizeTypos(String(rawMessage).trim().toLowerCase());
  if (!msg) return null;

  if (/^(hi|hello|hey|hii+|namaste|hola|yo|hlo|hlw)\b/.test(msg)) {
    return 'Hey! Welcome to AV Software. Main Ashok ki team se hoon — aap mujhse humare Projects, Pricing, Tech Stack, ya apne naye project ke baare me kuch bhi pooch sakte hain.';
  }

  if (/\b(how are you|kaise ho|kya haal|kaisa hai|sab badhiya)\b/.test(msg)) {
    return 'Main bilkul badhiya hoon, shukriya! Aap batayein, kya aap koi website, mobile app, ya ERP system banwane ka plan kar rahe hain?';
  }

  if (/\b(who are you|kaun ho|tum kaun|bot|ai|assistant|ashok|owner|founder)\b/.test(msg)) {
    return 'Main AV Software (Ashok Kumar Varma) ka virtual assistant hoon. Hum Jaipur, India se WebGL/React websites, Mobile Apps, AI Chatbots, aur Frappe/ERPNext systems banate hain.';
  }

  if (/\b(thanks|thank you|thx|shukriya|dhanyawad|ok|okay|nice|great|cool|good)\b/.test(msg) && msg.split(/\s+/).length <= 4) {
    return 'You are welcome! Kabhi bhi koi project idea discuss karna ho toh yahin message karein ya ak228308@gmail.com par mail karein.';
  }

  if (/\b(contact|email|mail|phone|number|call|whatsapp|reach|jaipur|location|address)\b/.test(msg)) {
    return 'Aap Ashok (AV Software, Jaipur) se directly ak228308@gmail.com ya +91 9636366250 par connect kar sakte hain, ya upar Follow-up button se apna brief bhej sakte hain.';
  }

  if (/\b(price|pricing|cost|budget|quote|charge|charges|kitna|rate|hire|paisa|paise)\b/.test(msg)) {
    return 'Pricing project ke scope par depend karti hai — ek clean portfolio/business site jaldi aur budget-friendly ban jaati hai, jabki Custom ERP ya Mobile App module-wise scope hoti hai. Aap Follow-up me apni requirement bhej dein, 24h me exact quote mil jayega.';
  }

  const [projects, blogs] = await Promise.all([
    Project.find().sort({ sort_order: 1 }).limit(12).lean(),
    Blog.find().sort({ created_at: -1 }).limit(8).lean()
  ]);

  const matchedProjects = projects.filter((p) => {
    const hay = `${p.name} ${p.tag} ${p.tech_stack} ${p.summary}`.toLowerCase();
    return msg.split(/\s+/).some((w) => w.length > 2 && hay.includes(w));
  });

  if (matchedProjects.length > 0) {
    const top = matchedProjects.slice(0, 2).map((p) => `• ${p.name} (${p.tech_stack}): ${p.summary}`).join('\n');
    return `Ji bilkul, isse related humara kaam dekhein:\n${top}\n\nAgar aapko aisa hi kuch banwana hai toh Follow-up click karein ya ak228308@gmail.com par likhein.`;
  }

  if (/\b(project|projects|work|portfolio|built|demo|website|app|software)\b/.test(msg) && projects.length > 0) {
    const list = projects.slice(0, 4).map((p) => `• ${p.name} — ${p.tag}`).join('\n');
    return `Humne ${projects.length} major projects live kiye hain, jaise:\n${list}\n\nSaare 3D showcases dekhne ke liye /work page check karein!`;
  }

  if (/\b(blog|blogs|article|articles|read|guide|insights)\b/.test(msg) && blogs.length > 0) {
    const list = blogs.slice(0, 3).map((b) => `• ${b.title} (${b.read_time})`).join('\n');
    return `Humare latest engineering articles:\n${list}\n\nPoora padhne ke liye /blog page par jayein.`;
  }

  return 'Samajh gaya! Main AV Software ka portfolio assistant hoon, isliye mujhe Web, Mobile Apps, AI, aur ERP projects ke baare me sabse zyada pata hai. 🙂 Aapka message team tak pahunch gaya hai — tab tak aap mujhse Projects, Pricing, ya Contact details pooch sakte hain.';
}

module.exports = { generateReply };

const Project = require('./models/Project');
const Blog = require('./models/Blog');

async function generateReply(rawMessage = '') {
  const msg = String(rawMessage).trim().toLowerCase();
  if (!msg) return null;

  if (/^(hi|hello|hey|hii+|namaste|hola|yo)\b/.test(msg)) {
    return 'Hi! Welcome to AV Software. Ask me about our Projects (Pharma-ERP, Hariom Interior, Optomatic, Rashi-Chart, Chat-Boot), Pricing, or Contact details — or click Follow-up to share your brief.';
  }

  if (/\b(contact|email|mail|phone|number|call|whatsapp|reach)\b/.test(msg)) {
    return 'You can reach Ashok (AV Software) directly at ak228308@gmail.com or +91 9636366250, or click the Follow-up button above to send your project details.';
  }

  if (/\b(price|pricing|cost|budget|quote|charge|charges|kitna|rate|hire)\b/.test(msg)) {
    return 'Project pricing depends on scope: Landing/Portfolio sites start lean, while Custom Frappe/ERPNext systems and AI/Mobile apps are scoped per module. Share your requirements via Follow-up or email ak228308@gmail.com for a 24h proposal.';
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
    return `Here is what we built:\n${top}\n\nWant something similar? Click Follow-up or reach out at ak228308@gmail.com.`;
  }

  if (/\b(project|projects|work|portfolio|built|demo)\b/.test(msg) && projects.length > 0) {
    const list = projects.slice(0, 4).map((p) => `• ${p.name} — ${p.tag}`).join('\n');
    return `We have ${projects.length} featured projects:\n${list}\n\nCheck the /work page for all 3D showcases, or ask about any specific one!`;
  }

  if (/\b(blog|blogs|article|articles|read|guide|insights)\b/.test(msg) && blogs.length > 0) {
    const list = blogs.slice(0, 3).map((b) => `• ${b.title} (${b.read_time})`).join('\n');
    return `Latest engineering articles:\n${list}\n\nRead them on the /blog page.`;
  }

  return 'Thanks for your message! Our team has received it. Meanwhile, you can ask me about our Projects, Pricing, or Contact details (ak228308@gmail.com).';
}

module.exports = { generateReply };

export const navItems = [
  { id: 'overview', label: 'Overview', mark: '01' },
  { id: 'projects', label: 'Projects', mark: '02' },
  { id: 'articles', label: 'Articles', mark: '03' },
  { id: 'inquiries', label: 'Inquiries', mark: '04' },
  { id: 'stats', label: 'Site stats', mark: '05' },
  { id: 'chats', label: 'Chat inbox', mark: '06' },
  { id: 'whatsapp', label: 'WhatsApp', mark: '07' },
  { id: 'visitors', label: 'Visitors', mark: '08' }
];

export const blankProject = {
  category: 'erp', tag: '', name: '', summary: '', tech_stack: '', metrics: '',
  demo_url: '', github_url: '', image_url: '', sort_order: 0
};

export const blankArticle = {
  title: '', slug: '', excerpt: '', content: '', category: 'engineering',
  read_time: '5 min read', author: 'STUDIO.DEV', tags: ''
};

export function getId(item) {
  return item?._id || item?.id;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

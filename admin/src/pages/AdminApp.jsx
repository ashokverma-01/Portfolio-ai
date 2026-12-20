import React from 'react';
import '../styles/admin.css';
import { Icon, Field, StatCard, Modal } from '../components/AdminUI.jsx';
import LoginScreen from '../components/LoginScreen.jsx';
import AdminNavigation from '../components/AdminNavigation.jsx';
import HeroPortraitManager from '../components/HeroPortraitManager.jsx';
import ChatInbox from '../components/ChatInbox.jsx';
import WhatsAppPanel from '../components/WhatsAppPanel.jsx';
import VisitorInsights from '../components/VisitorInsights.jsx';
import VisitorPhotoGallery from '../components/VisitorPhotoGallery.jsx';
import { navItems, blankProject, blankArticle, getId, formatDate } from '../config/adminContent.js';
import { requestAdminApi, verifyAdminKey } from '../services/adminApi.js';

export default function AdminApp() {
  const [apiKey, setApiKey] = React.useState(() => window.sessionStorage.getItem('portfolio-admin-key') || '');
  const [authenticated, setAuthenticated] = React.useState(() => Boolean(window.sessionStorage.getItem('portfolio-admin-key')));
  const [activeSection, setActiveSection] = React.useState('overview');
  const [projects, setProjects] = React.useState([]);
  const [articles, setArticles] = React.useState([]);
  const [inquiries, setInquiries] = React.useState([]);
  const [stats, setStats] = React.useState({});
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [loginBusy, setLoginBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [projectEditor, setProjectEditor] = React.useState(null);
  const [articleEditor, setArticleEditor] = React.useState(null);
  const [statsDraft, setStatsDraft] = React.useState([]);

  const apiRequest = React.useCallback((url, options = {}) => requestAdminApi(url, options, apiKey, () => {
    window.sessionStorage.removeItem('portfolio-admin-key');
    setAuthenticated(false);
    setApiKey('');
  }), [apiKey]);

  const refreshData = React.useCallback(async () => {
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      apiRequest('/api/projects'),
      apiRequest('/api/blogs'),
      apiRequest('/api/contact'),
      apiRequest('/api/stats')
    ]);
    const messages = [];
    if (results[0].status === 'fulfilled') setProjects(results[0].value.projects || []); else messages.push(`Projects: ${results[0].reason.message}`);
    if (results[1].status === 'fulfilled') setArticles(results[1].value.blogs || []); else messages.push(`Articles: ${results[1].reason.message}`);
    if (results[2].status === 'fulfilled') setInquiries(results[2].value.inquiries || []); else messages.push(`Inquiries: ${results[2].reason.message}`);
    if (results[3].status === 'fulfilled') {
      const nextStats = results[3].value.stats || {};
      setStats(nextStats);
      setStatsDraft(Object.entries(nextStats).filter(([key]) => key !== 'hero_image_url').map(([key, value]) => ({ key, value })));
    } else messages.push(`Stats: ${results[3].reason.message}`);
    if (messages.length) setError(messages.join(' '));
    setLoading(false);
  }, [apiRequest]);

  React.useEffect(() => {
    document.title = 'ADMIN CONTROL — AV SOFTWARE';
    document.body.classList.add('admin-mode');
    return () => document.body.classList.remove('admin-mode');
  }, []);

  React.useEffect(() => {
    if (authenticated) refreshData();
  }, [authenticated, refreshData]);

  const login = async (candidate) => {
    setLoginBusy(true);
    setError('');
    try {
      await verifyAdminKey(candidate);
      window.sessionStorage.setItem('portfolio-admin-key', candidate);
      setApiKey(candidate);
      setAuthenticated(true);
    } catch (loginError) {
      setError(loginError.message || 'Could not verify admin access.');
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = () => {
    window.sessionStorage.removeItem('portfolio-admin-key');
    setApiKey('');
    setAuthenticated(false);
    setProjects([]);
    setArticles([]);
    setInquiries([]);
    setStats({});
    setNotice('');
    setError('');
  };

  const flash = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  };

  const saveProject = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data, isNew } = projectEditor;
      await apiRequest(isNew ? '/api/projects' : `/api/projects/${getId(data)}`, {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify(data)
      });
      setProjectEditor(null);
      flash(isNew ? 'Project added to the portfolio.' : 'Project changes saved.');
      await refreshData();
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(false); }
  };

  const deleteProject = async (project) => {
    if (!window.confirm(`Delete “${project.name}” from the portfolio?`)) return;
    try { await apiRequest(`/api/projects/${getId(project)}`, { method: 'DELETE' }); flash('Project removed.'); await refreshData(); }
    catch (deleteError) { setError(deleteError.message); }
  };

  const openArticleEditor = async (article) => {
    setError('');
    if (!article) { setArticleEditor({ data: { ...blankArticle }, isNew: true }); return; }
    setBusy(true);
    try {
      const result = await apiRequest(`/api/blogs/${encodeURIComponent(article.slug || getId(article))}`);
      setArticleEditor({ data: { ...blankArticle, ...result.blog, _id: getId(article) }, isNew: false });
    } catch (loadError) { setError(loadError.message); }
    finally { setBusy(false); }
  };

  const saveArticle = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data, isNew } = articleEditor;
      await apiRequest(isNew ? '/api/blogs' : `/api/blogs/${getId(data)}`, {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify(data)
      });
      setArticleEditor(null);
      flash(isNew ? 'Article published.' : 'Article updated.');
      await refreshData();
    } catch (saveError) { setError(saveError.message); }
    finally { setBusy(false); }
  };

  const deleteArticle = async (article) => {
    if (!window.confirm(`Delete “${article.title}”?`)) return;
    try { await apiRequest(`/api/blogs/${getId(article)}`, { method: 'DELETE' }); flash('Article deleted.'); await refreshData(); }
    catch (deleteError) { setError(deleteError.message); }
  };

  const updateInquiryStatus = async (inquiry, status) => {
    try {
      await apiRequest(`/api/contact/${getId(inquiry)}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      flash(`Inquiry marked ${status}.`);
      await refreshData();
    } catch (updateError) { setError(updateError.message); }
  };

  const deleteInquiry = async (inquiry) => {
    if (!window.confirm(`Delete inquiry ${inquiry.ref_id}? This cannot be undone.`)) return;
    try { await apiRequest(`/api/contact/${getId(inquiry)}`, { method: 'DELETE' }); flash('Inquiry deleted.'); await refreshData(); }
    catch (deleteError) { setError(deleteError.message); }
  };

  const saveStats = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(statsDraft.filter((row) => row.key.trim()).map((row) => [row.key.trim(), row.value]));
    if (!Object.keys(payload).length) { setError('Add at least one stat before saving.'); return; }
    setBusy(true);
    setError('');
    try { await apiRequest('/api/stats', { method: 'PUT', body: JSON.stringify(payload) }); flash('Site stats saved.'); await refreshData(); }
    catch (saveError) { setError(saveError.message); }
    finally { setBusy(false); }
  };

  if (!authenticated) return <LoginScreen onLogin={login} busy={loginBusy} error={error} />;

  const unreadCount = inquiries.filter((item) => item.status === 'unread').length;
  const activeLabel = navItems.find((item) => item.id === activeSection)?.label || 'Overview';

  return <main className="admin-shell">
    <aside className="admin-sidebar">
      <a className="admin-brand" href="/" aria-label="AV Software home"><span className="admin-brand-mark">AV</span><span>SOFTWARE <i>/ ADMIN</i></span></a>
      <div className="admin-side-status"><span className="admin-status-dot" /> PRIVATE WORKSPACE <small>LOCAL / SECURE</small></div>
      <div className="admin-side-label">MANAGEMENT</div>
      <AdminNavigation activeSection={activeSection} activeLabel={activeLabel} unreadCount={unreadCount} onSelect={setActiveSection} />
      <div className="admin-sidebar-bottom"><div><span className="admin-avatar">AV</span><span><strong>Administrator</strong><small>CONTROL ACCESS</small></span></div><button type="button" className="admin-logout" onClick={logout} aria-label="Log out"><Icon name="logout" /></button></div>
    </aside>

    <section className="admin-main">
      <header className="admin-topbar"><div className="admin-breadcrumb"><span>AV / ADMIN</span><i>/</i><strong>{activeLabel.toUpperCase()}</strong></div><div className="admin-top-actions"><span className="admin-live"><i /> ALL SYSTEMS</span><button className="admin-icon-button" type="button" onClick={refreshData} disabled={loading} aria-label="Refresh panel"><Icon name="refresh" /></button><a className="admin-view-site" href="/" target="_blank" rel="noreferrer">VIEW SITE <Icon name="arrow" /></a></div></header>
      <div className="admin-content">
        <div className="admin-page-heading"><div><span className="admin-eyebrow">STUDIO.DEV / CONTENT OPERATIONS</span><h1>{activeSection === 'overview' ? <>Control <em>room.</em></> : activeLabel}</h1><p>{activeSection === 'overview' ? 'A focused overview of your portfolio content and incoming work.' : activeSection === 'whatsapp' ? 'Manage the WhatsApp account linked to your website chat.' : activeSection === 'chats' ? 'Select a visitor to see their conversation and shared contact details.' : `Manage ${activeLabel.toLowerCase()} across the public portfolio.`}</p></div><div className="admin-date"><span>LOCAL SESSION</span><strong>{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' }).toUpperCase()}</strong></div></div>

        {notice && <div className="admin-alert is-success" role="status">{notice}</div>}
        {error && <div className="admin-alert is-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss message"><Icon name="close" /></button></div>}

        {activeSection === 'chats' && <ChatInbox apiRequest={apiRequest} refreshing={loading} />}
        {activeSection === 'whatsapp' && <WhatsAppPanel apiRequest={apiRequest} />}
        {activeSection === 'visitors' && <VisitorInsights apiRequest={apiRequest} />}
        {activeSection === 'overview' && <>
          <div className="admin-stats-grid"><StatCard label="SELECTED PROJECTS" value={projects.length.toString().padStart(2, '0')} meta="LIVE PORTFOLIO ITEMS" /><StatCard label="PUBLISHED ARTICLES" value={articles.length.toString().padStart(2, '0')} meta="JOURNAL ENTRIES" /><StatCard label="OPEN INQUIRIES" value={unreadCount.toString().padStart(2, '0')} meta="AWAITING A RESPONSE" accent /><StatCard label="SITE METRICS" value={Object.keys(stats).length.toString().padStart(2, '0')} meta="CONFIGURED VALUES" /></div>
          <div className="admin-overview-grid">
            <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-eyebrow">LATEST TRANSMISSIONS</span><h2>Recent inquiries</h2></div><button className="admin-text-button" type="button" onClick={() => setActiveSection('inquiries')}>VIEW ALL <Icon name="arrow" /></button></div>
              {loading ? <div className="admin-empty">Loading inquiries…</div> : inquiries.length === 0 ? <div className="admin-empty">No inquiries received yet.</div> : <div className="admin-recent-list">{inquiries.slice(0, 5).map((item) => <article className="admin-recent-row" key={getId(item)}><span className={`admin-status-pill is-${item.status}`}>{item.status}</span><div><strong>{item.name}</strong><small>{item.scope || 'Project inquiry'} · {formatDate(item.created_at)}</small></div><a href={`mailto:${item.email}`} aria-label={`Email ${item.name}`}>↗</a></article>)}</div>}
            </section>
            <section className="admin-panel admin-quick-panel"><span className="admin-eyebrow">QUICK ACTION</span><h2>Keep the portfolio current.</h2><p>Add a new build, publish an engineering article, or respond to a project request.</p><div><button type="button" onClick={() => { setActiveSection('projects'); setProjectEditor({ data: { ...blankProject }, isNew: true }); }}><Icon name="plus" /> ADD PROJECT</button><button type="button" onClick={() => { setActiveSection('articles'); setArticleEditor({ data: { ...blankArticle }, isNew: true }); }}><Icon name="plus" /> WRITE ARTICLE</button></div><span className="admin-watermark">AV</span></section>
          </div>
        </>}

        {activeSection === 'projects' && <section className="admin-panel admin-content-panel"><div className="admin-panel-heading"><div><span className="admin-eyebrow">PORTFOLIO / BUILDS</span><h2>Selected projects <small>{projects.length.toString().padStart(2, '0')}</small></h2></div><button type="button" className="admin-button is-primary" onClick={() => setProjectEditor({ data: { ...blankProject }, isNew: true })}><Icon name="plus" /> ADD PROJECT</button></div>
          {loading ? <div className="admin-empty">Loading projects…</div> : projects.length === 0 ? <div className="admin-empty">No projects yet. Add the first portfolio project.</div> : <div className="admin-table-wrap"><table className="admin-table admin-projects"><thead><tr><th>PROJECT</th><th>CATEGORY</th><th>TECH STACK</th><th>ORDER</th><th>ACTIONS</th></tr></thead><tbody>{projects.map((project) => <tr key={getId(project)}><td><strong>{project.name}</strong><small>{project.tag || project.summary}</small></td><td data-label="Category"><span className="admin-category">{project.category}</span></td><td data-label="Tech stack">{project.tech_stack || '—'}</td><td data-label="Order">{project.sort_order ?? 0}</td><td><div className="admin-row-actions"><button type="button" onClick={() => setProjectEditor({ data: { ...blankProject, ...project }, isNew: false })} aria-label={`Edit ${project.name}`}><Icon name="edit" /></button><button type="button" className="is-danger" onClick={() => deleteProject(project)} aria-label={`Delete ${project.name}`}><Icon name="trash" /></button></div></td></tr>)}</tbody></table></div>}
        </section>}

        {activeSection === 'articles' && <section className="admin-panel admin-content-panel"><div className="admin-panel-heading"><div><span className="admin-eyebrow">TECHNICAL JOURNAL</span><h2>Articles <small>{articles.length.toString().padStart(2, '0')}</small></h2></div><button type="button" className="admin-button is-primary" onClick={() => openArticleEditor(null)}><Icon name="plus" /> WRITE ARTICLE</button></div>
          {loading ? <div className="admin-empty">Loading articles…</div> : articles.length === 0 ? <div className="admin-empty">No articles yet. Write the first journal entry.</div> : <div className="admin-article-grid">{articles.map((article) => <article className="admin-article-card" key={getId(article)}><div className="admin-article-meta"><span>{article.category || 'ENGINEERING'}</span><small>{article.read_time || '5 min read'}</small></div><h3>{article.title}</h3><p>{article.excerpt}</p><footer><span>{formatDate(article.created_at)}</span><div className="admin-row-actions"><button type="button" onClick={() => openArticleEditor(article)} aria-label={`Edit ${article.title}`}><Icon name="edit" /></button><button type="button" className="is-danger" onClick={() => deleteArticle(article)} aria-label={`Delete ${article.title}`}><Icon name="trash" /></button></div></footer></article>)}</div>}
        </section>}

        {activeSection === 'inquiries' && <section className="admin-panel admin-content-panel"><div className="admin-panel-heading"><div><span className="admin-eyebrow">SECURE CLIENT LEDGER</span><h2>Project inquiries <small>{inquiries.length.toString().padStart(2, '0')}</small></h2></div><span className="admin-live"><i /> PRIVATE</span></div>
          {loading ? <div className="admin-empty">Loading inquiries…</div> : inquiries.length === 0 ? <div className="admin-empty">No inquiries received yet.</div> : <div className="admin-inquiry-list">{inquiries.map((item) => <article className="admin-inquiry-card" key={getId(item)}><header><div><span className="admin-eyebrow">{item.ref_id}</span><h3>{item.name}</h3><a href={`mailto:${item.email}`}>{item.email}</a></div><div className="admin-inquiry-controls"><select value={item.status || 'unread'} onChange={(event) => updateInquiryStatus(item, event.target.value)} aria-label={`Change status for ${item.name}`}><option value="unread">Unread</option><option value="contacted">Contacted</option><option value="archived">Archived</option></select><button className="admin-row-action is-danger" type="button" onClick={() => deleteInquiry(item)} aria-label={`Delete inquiry ${item.ref_id}`}><Icon name="trash" /></button></div></header><div className="admin-inquiry-details"><span><small>SCOPE</small>{item.scope || '—'}</span><span><small>BUDGET</small>{item.budget || '—'}</span><span><small>TIMELINE</small>{item.timeline || '—'}</span><span><small>RECEIVED</small>{formatDate(item.created_at)}</span></div>{item.details && <p>{item.details}</p>}</article>)}</div>}
        </section>}

        {activeSection === 'stats' && <section className="admin-panel admin-content-panel"><div className="admin-panel-heading"><div><span className="admin-eyebrow">PUBLIC HOMEPAGE / METRICS</span><h2>Site statistics</h2></div><span className="admin-live"><i /> LIVE DATA</span></div><p className="admin-panel-intro">These key/value pairs are saved to MongoDB and used by the portfolio stats endpoint.</p><HeroPortraitManager imageUrl={stats.hero_image_url || ''} apiRequest={apiRequest} onSaved={(url) => setStats((current) => ({ ...current, hero_image_url: url }))} /><VisitorPhotoGallery apiRequest={apiRequest} /><form className="admin-stats-editor" onSubmit={saveStats}><div className="admin-stat-edit-head"><span>STAT KEY</span><span>DISPLAY VALUE</span><span /></div>{statsDraft.map((row, index) => <div className="admin-stat-edit-row" key={index}><input aria-label="Stat key" value={row.key} onChange={(event) => setStatsDraft((current) => current.map((item, i) => i === index ? { ...item, key: event.target.value } : item))} placeholder="projects_completed" /><input aria-label="Display value" value={row.value} onChange={(event) => setStatsDraft((current) => current.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} placeholder="45+" /><button type="button" onClick={() => setStatsDraft((current) => current.filter((_, i) => i !== index))} aria-label="Remove statistic"><Icon name="trash" /></button></div>)}<button className="admin-add-stat" type="button" onClick={() => setStatsDraft((current) => [...current, { key: '', value: '' }])}><Icon name="plus" /> ADD METRIC</button><div className="admin-stats-actions"><small>Saving replaces values for matching keys; other database stats remain unchanged.</small><button className="admin-button is-primary" type="submit" disabled={busy}>{busy ? 'SAVING…' : 'SAVE STATISTICS'} <Icon name="arrow" /></button></div></form></section>}

        <footer className="admin-footer"><span>AV SOFTWARE / ADMIN CONTROL</span><span>PRIVATE SESSION · KEY STORED IN THIS TAB ONLY</span></footer>
      </div>
    </section>

    {projectEditor && <Modal title={projectEditor.isNew ? 'Add project' : 'Edit project'} subtitle="Project details shown in the public selected work section." onClose={() => setProjectEditor(null)} onSubmit={saveProject} submitLabel={projectEditor.isNew ? 'CREATE PROJECT' : 'SAVE PROJECT'} busy={busy}>
      <div className="admin-form-grid"><Field label="PROJECT NAME" value={projectEditor.data.name} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, name: e.target.value } }))} required placeholder="Interior Design Studio ERP" /><label className="admin-field"><span>CATEGORY</span><select value={projectEditor.data.category} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, category: e.target.value } }))}><option value="erp">Frappe / ERPNext</option><option value="webgl">WebGL & 3D</option><option value="cloud">Cloud & DevOps</option><option value="fintech">Fintech automation</option><option value="other">Other</option></select></label><Field label="CATEGORY LABEL" value={projectEditor.data.tag} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, tag: e.target.value } }))} placeholder="FRAPPE / ERPNEXT CUSTOM APP" /><Field label="TECH STACK" value={projectEditor.data.tech_stack} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, tech_stack: e.target.value } }))} placeholder="React · Node.js · MongoDB" /><Field label="SUMMARY" value={projectEditor.data.summary} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, summary: e.target.value } }))} multiline rows={4} required placeholder="What the project does…" /><Field label="PUBLISHED METRICS" value={projectEditor.data.metrics} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, metrics: e.target.value } }))} placeholder="60 FPS · 22,000 particles" /><div className="admin-field" style={{ display: 'grid', gap: '0.45rem' }}>
  <span>PROJECT IMAGE (CLOUDINARY)</span>
  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
    <label className="admin-button" style={{ cursor: 'pointer' }}>
      Upload Image
      <input
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          try {
            const fd = new FormData();
            fd.append('image', file);
            const res = await apiRequest('/api/upload', { method: 'POST', body: fd });
            if (res?.url) {
              setProjectEditor((s) => ({ ...s, data: { ...s.data, image_url: res.url } }));
              showNotice('Image uploaded to Cloudinary.');
            }
          } catch (err) {
            showNotice(err.message || 'Image upload failed.', 'error');
          } finally {
            setBusy(false);
            e.target.value = '';
          }
        }}
      />
    </label>
    {projectEditor.data.image_url && (
      <img src={projectEditor.data.image_url} alt="Preview" style={{ width: '56px', height: '38px', objectFit: 'cover', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.12)' }} />
    )}
  </div>
  <input
    type="text"
    value={projectEditor.data.image_url}
    onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, image_url: e.target.value } }))}
    placeholder="https://res.cloudinary.com/..."
  />
</div><Field label="DEMO URL" value={projectEditor.data.demo_url} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, demo_url: e.target.value } }))} placeholder="https://…" /><Field label="GITHUB URL" value={projectEditor.data.github_url} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, github_url: e.target.value } }))} placeholder="https://github.com/…" /><Field label="SORT ORDER" type="number" value={projectEditor.data.sort_order} onChange={(e) => setProjectEditor((s) => ({ ...s, data: { ...s.data, sort_order: Number(e.target.value) } }))} /></div>
    </Modal>}

    {articleEditor && <Modal title={articleEditor.isNew ? 'Write article' : 'Edit article'} subtitle="Publish a technical journal entry to the public blog." onClose={() => setArticleEditor(null)} onSubmit={saveArticle} submitLabel={articleEditor.isNew ? 'PUBLISH ARTICLE' : 'SAVE ARTICLE'} busy={busy}>
      <div className="admin-form-grid"><Field label="ARTICLE TITLE" value={articleEditor.data.title} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, title: e.target.value } }))} required placeholder="Engineering insights" /><Field label="URL SLUG" value={articleEditor.data.slug} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, slug: e.target.value } }))} placeholder="Leave blank to generate from title" /><Field label="CATEGORY" value={articleEditor.data.category} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, category: e.target.value } }))} placeholder="engineering" /><Field label="READ TIME" value={articleEditor.data.read_time} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, read_time: e.target.value } }))} placeholder="5 min read" /><Field label="AUTHOR" value={articleEditor.data.author} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, author: e.target.value } }))} placeholder="STUDIO.DEV" /><Field label="TAGS" value={articleEditor.data.tags} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, tags: e.target.value } }))} placeholder="WebGL, ERPNext, architecture" /><Field label="EXCERPT" value={articleEditor.data.excerpt} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, excerpt: e.target.value } }))} multiline rows={3} placeholder="A short preview for the article list" /><Field label="ARTICLE CONTENT" value={articleEditor.data.content} onChange={(e) => setArticleEditor((s) => ({ ...s, data: { ...s.data, content: e.target.value } }))} multiline rows={11} required placeholder="Write the full article…" /></div>
    </Modal>}
  </main>;
}

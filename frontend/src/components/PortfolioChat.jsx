import React from 'react';
import useChatPresence from './useChatPresence.js';
import './PortfolioChat.css';

const ChatFollowUp = React.lazy(() => import('./ChatFollowUp.jsx'));

function ChatIcon({ close = false }) {
  return close ? (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.25v2.5M9.5 3.25h5" />
      <rect x="4.25" y="6.25" width="15.5" height="14.5" rx="5" />
      <path d="M4.5 12H2.75v4.25H5M19.5 12h1.75v4.25H19M9 13h.01M15 13h.01M9.5 16.5c1.4 1.1 3.6 1.1 5 0" />
      <circle cx="12" cy="3" r="1" />
    </svg>
  );
}

export const ChatLauncherContext = React.createContext(null);

const floatingChat = window.matchMedia('(max-width: 760px), (max-width: 1023px) and (pointer: coarse)');

function subscribeToLayout(onChange) {
  floatingChat.addEventListener('change', onChange);
  return () => floatingChat.removeEventListener('change', onChange);
}

export default function PortfolioChat({ children, page }) {
  const floating = React.useSyncExternalStore(subscribeToLayout, () => floatingChat.matches);
  const [followUp, setFollowUp] = React.useState(false);
  const [requested, setRequested] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [guest, setGuest] = React.useState('');
  const [draft, setDraft] = React.useState('');
  const [isSending, setIsSending] = React.useState(false);
  const [sendError, setSendError] = React.useState('');
  const [isListening, setIsListening] = React.useState(false);
  const [voiceError, setVoiceError] = React.useState('');
  const [messages, setMessages] = React.useState([]);
  const panelRef = React.useRef(null);
  const messageEnd = React.useRef(null);
  const messageId = React.useRef(1);
  const recognitionRef = React.useRef(null);
  const presence = useChatPresence(page, open && !followUp);

  // Some mobile keyboards shrink only the visual viewport, leaving fixed
  // elements positioned behind the keyboard even when they use dvh.
  React.useLayoutEffect(() => {
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    if (!open || !panel || !viewport) return;
    let frame;
    function fitPanel() {
      const covered = window.innerHeight - viewport.height;
      if (covered < 80 || viewport.scale !== 1) {
        delete panel.dataset.keyboard;
        return;
      }
      panel.dataset.keyboard = viewport.height < 260 ? 'compact' : 'open';
      panel.style.setProperty('--visible-height', viewport.height + 'px');
      panel.style.setProperty('--covered-bottom', Math.max(0, covered - viewport.offsetTop) + 'px');
      const field = document.activeElement;
      const form = panel.querySelector('.chat-follow-up');
      if (form?.contains(field)) {
        const bounds = form.getBoundingClientRect();
        const input = field.getBoundingClientRect();
        if (input.bottom > bounds.bottom || input.top < bounds.top) {
          form.scrollTop += input.top - bounds.top - (bounds.height - input.height) / 2;
        }
      }
    }
    function scheduleFit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fitPanel);
    }
    fitPanel();
    viewport.addEventListener('resize', scheduleFit);
    viewport.addEventListener('scroll', scheduleFit);
    panel.addEventListener('focusin', scheduleFit);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', scheduleFit);
      viewport.removeEventListener('scroll', scheduleFit);
      panel.removeEventListener('focusin', scheduleFit);
    };
  }, [open]);

  React.useLayoutEffect(() => {
    const log = messageEnd.current?.parentElement;
    if (!log || !window.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      if (document.activeElement?.id === 'portfolio-chat-input') log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, [open, followUp]);

  React.useEffect(() => {
    if (!open || isSending) return;
    const controller = new AbortController();
    let stream;
    let timer;
    let syncing = false;
    let pending = false;
    let previous;
    const schedule = delay => {
      window.clearTimeout(timer);
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, delay);
    };
    async function refresh() {
      if (controller.signal.aborted || document.hidden) return;
      if (syncing) { pending = true; return; }
      syncing = true;
      window.clearTimeout(timer);
      const request = new AbortController();
      const cancel = () => request.abort();
      controller.signal.addEventListener('abort', cancel);
      const timeout = window.setTimeout(cancel, 8000);
      try {
        const response = await fetch('/api/chat/session', { signal: request.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Unable to sync');
        const snapshot = await response.json();
        if (controller.signal.aborted) return;
        // SSE signals are process-local. Also reconcile missed events and stalled streams.
        if (snapshot.guest || snapshot.turns.length) {
          schedule(6000);
          if (!stream && window.EventSource) {
            stream = new EventSource('/api/chat/events');
            stream.onmessage = refresh;
            stream.onerror = () => {
              stream?.close();
              stream = null;
              schedule(3000);
            };
          }
        }
        const current = JSON.stringify(snapshot);
        if (current === previous) return;
        previous = current;
        setGuest(snapshot.guest || '');
        const restored = snapshot.turns.flatMap(turn => {
          const result = [{ id: turn._id, role: turn.source === 'team' ? 'team' : 'user', text: turn.message, time: turn.createdAt }];
          if (turn.reply) result.push({ id: turn._id + '-reply', role: turn.mode || 'assistant', text: turn.reply });
          return result;
        });
        setMessages(restored);
      } catch {
        schedule(6000);
      } finally {
        window.clearTimeout(timeout);
        controller.signal.removeEventListener('abort', cancel);
        syncing = false;
        if (pending) { pending = false; schedule(0); }
      }
    }
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
    return () => {
      controller.abort();
      stream?.close();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [open, isSending]);

  const stopListening = () => {
    recognitionRef.current?.stop();
  };

  React.useEffect(() => {
    if (open) messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, open]);

  const closeCurrentView = React.useCallback(() => {
    if (followUp) setFollowUp(false);
    else setOpen(false);
  }, [followUp]);

  React.useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeCurrentView();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, closeCurrentView]);

  React.useEffect(() => () => {
    recognitionRef.current?.abort();
  }, []);

  React.useEffect(() => {
    if (open) return;
    setFollowUp(false);
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setIsListening(false);
  }, [open]);

  const send = async (text = draft, source = 'text') => {
    const message = text.trim();
    if (!message || isSending) return;
    presence.current?.setTyping(false);
    const id = ++messageId.current;
    setSendError('');
    setRequested(false);
    setMessages(current => [...current, { id, role: 'user', text: message, pending: true }]);
    setDraft('');
    setIsSending(true);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, action: 'human', page, source })
      });
      const result = await response.json();
      if (!response.ok || !result.saved) throw new Error(result.error || 'Could not confirm sending. Please try again.');
      presence.current?.resume();
      setMessages(current => current.map(item => item.id === id ? { ...item, pending: false } : item));
    } catch (error) {
      setMessages(current => current.filter(item => item.id !== id));
      setDraft(message);
      setSendError(error.message || 'Could not confirm sending. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const toggleListening = () => {
    setSendError('');
    if (isListening) {
      stopListening();
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError('Voice input is not available in this browser. You can still type your message.');
      return;
    }
    setVoiceError('');
    const recognition = new Recognition();
    recognition.lang = navigator.language || 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    let submitted = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      let interim = '';
      let finalText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const phrase = event.results[index][0]?.transcript || '';
        if (event.results[index].isFinal) finalText += phrase;
        else interim += phrase;
      }
      setDraft(finalText || interim);
      if (finalText.trim() && !submitted) {
        submitted = true;
        recognition.stop();
        send(finalText.trim(), 'voice');
      }
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      const message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Allow microphone access in your browser to use voice input.'
        : event.error === 'no-speech'
          ? 'I did not catch that. Tap the mic and try again.'
          : 'Voice input stopped. Please try again or type your message.';
      setVoiceError(message);
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError('The microphone is busy. Please try again.');
    }
  };

  const launcher = (
    <button
      className={`portfolio-chat-launcher${floating ? ' is-floating' : ''}${open ? ' is-open' : ''}`}
      type="button"
      onClick={() => setOpen((current) => !current)}
      aria-expanded={open}
      aria-controls="portfolio-chat-panel"
      aria-hidden={open}
      tabIndex={open ? -1 : 0}
      aria-label={open ? 'Close portfolio chat' : 'Open portfolio chat'}
    >
      <span className={`portfolio-chat-launcher-icon${open ? ' is-open' : ''}`}><ChatIcon close={open} /></span>
      <span className="portfolio-chat-launcher-label">{open ? 'CLOSE' : 'CHAT'}</span>
    </button>
  );

  return <>
    <ChatLauncherContext.Provider value={floating ? null : launcher}>{children}</ChatLauncherContext.Provider>
    {floating && launcher}
    <div className={`portfolio-chat${open ? ' is-open' : ''}`}>
      {open && (
        <section ref={panelRef} className="portfolio-chat-panel" data-follow-up={followUp} id="portfolio-chat-panel" role="dialog" aria-label="Chat with the team">
          <header className="portfolio-chat-header">
            <div className="portfolio-chat-heading">
              <span className="portfolio-chat-kicker">{guest ? <>Guest <span className="portfolio-chat-guest">{guest}</span></> : 'STUDIO / DIRECT LINE'}</span>
              <strong>AV Software team</strong>
            </div>
            {!followUp && (
              <button type="button" className="portfolio-chat-follow" aria-label="Request a follow-up"
                disabled={isSending || isListening}
                onClick={() => { if (!recognitionRef.current) setFollowUp(true); }}>
                Follow-up
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12l8-8M4 4h8v8" /></svg>
              </button>
            )}
            <button className="portfolio-chat-close" type="button" onClick={closeCurrentView}
              aria-label={followUp ? 'Close follow-up form' : 'Close chat'}>
              <ChatIcon close />
            </button>
          </header>

          {followUp ? (
            <React.Suspense fallback={<p role="status">Loading form…</p>}>
              <ChatFollowUp page={page} onSaved={() => {
                presence.current?.resume();
                setRequested(true);
                setFollowUp(false);
              }} />
            </React.Suspense>
          ) : <>
          <div className="portfolio-chat-messages" aria-live="polite" aria-relevant="additions text">
            {!messages.length && (
              <div className="portfolio-chat-empty">
                <ChatIcon />
                <strong>How can we help?</strong>
                <p id="chat-sharing">We save your messages and share them with our team on WhatsApp. Our team can see your status, current site page and when you’re typing.</p>
              </div>
            )}
            {messages.map((message) => (
              <div className={`portfolio-chat-message is-${message.role}${message.pending ? ' is-pending' : ''}`} key={message.id}>
                <span className="portfolio-chat-message-label">
                  {{ assistant: 'ASSISTANT', ai: 'LOCAL AI', auto: 'AUTO REPLY', status: 'STUDIO', team: 'STUDIO TEAM', user: 'YOU' }[message.role]}
                  {message.pending && " · Sending…"}
                  {message.time && <time dateTime={message.time} title={new Date(message.time).toLocaleString()}>
                    {new Date(message.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </time>}
                </span>
                <p>{message.text}</p>
              </div>
            ))}
            {requested && <span role="status" className="portfolio-chat-notice">Your follow-up request was saved.</span>}
            <div ref={messageEnd} />
          </div>

          <form className="portfolio-chat-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <label className="portfolio-chat-input-label" htmlFor="portfolio-chat-input">Message the team</label>
            <div className="portfolio-chat-input-row">
              <button
                className={`portfolio-chat-mic${isListening ? ' is-listening' : ''}`}
                type="button"
                onClick={toggleListening}
                disabled={isSending}
                aria-label={isListening ? 'Stop listening' : 'Ask by voice'}
                aria-pressed={isListening}
                title={isListening ? 'Listening — tap to stop' : 'Ask by voice'}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" /></svg>
              </button>
              <input
                id="portfolio-chat-input"
                aria-describedby={!messages.length ? 'chat-sharing' : undefined}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setSendError('');
                  presence.current?.setTyping(Boolean(event.target.value.trim()));
                }}
                onBlur={() => presence.current?.setTyping(false)}
                placeholder="Message the team…"
                autoComplete="off"
                maxLength={500}
                disabled={isSending}
              />
              <button type="submit" aria-label="Send message" title="Send message" disabled={!draft.trim() || isSending || isListening}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 5l7 7-7 7" /></svg>
              </button>
            </div>
            {sendError && <span className="portfolio-chat-error" role="alert">{sendError}</span>}
            {(isListening || voiceError) && (
              <span className={`portfolio-chat-voice-status${isListening ? ' is-listening' : ''}`} role="status">
                {voiceError || 'Listening… speak now'}
              </span>
            )}
          </form>
          </>}
        </section>
      )}
    </div>
  </>;
}

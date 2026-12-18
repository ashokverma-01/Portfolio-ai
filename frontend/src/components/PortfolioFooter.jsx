import React from 'react';
import { ChatLauncherContext } from './PortfolioChat.jsx';
import TechTicker from './TechTicker.jsx';
import './PortfolioFooter.css';

const jaipurTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
});

export function FooterClock({ children }) {
  const launcher = React.useContext(ChatLauncherContext);
  const [time, setTime] = React.useState(() => jaipurTime.format(new Date()));

  React.useEffect(() => {
    const timer = window.setInterval(() => setTime(jaipurTime.format(new Date())), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="portfolio-clock">
      {children}
      <div className="footer-block-label">Local Time (IST)</div>
      <div className="clock-display">Jaipur {time}</div>
      {launcher}
    </div>
  );
}

export default function PortfolioFooter() {
  return (
    <div className="portfolio-footer">
      <TechTicker />
      <FooterClock />
    </div>
  );
}

// Short typing leases expire even if a phone sleeps before sending "stopped".
export const typingIdleMs = 1500;
export const typingRenewMs = 1200;
export const typingLeaseMs = 3000;
export const heartbeatMs = 5000;
export const onlineLeaseMs = 3 * heartbeatMs;
export const awayGraceMs = 3000;

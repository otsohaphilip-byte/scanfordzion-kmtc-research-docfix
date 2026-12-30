import React, { useEffect, useState } from 'react';
import {
  Laptop,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
  Trash2,
  AlertCircle,
  CheckCircle2,
  KeyRound,
} from 'lucide-react';
import {
  DeviceKind,
  clearAuthToken,
  detectDeviceKind,
  getDefaultDeviceLabel,
  getOrCreateDeviceId,
  safeFetchJson,
  setAuthToken,
} from '../lib/safeJson';
import { ModalShell } from './ModalShell';

export interface RegisteredDeviceInfo {
  deviceId: string;
  kind: DeviceKind;
  label: string;
  email: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface DeviceLimits {
  total: number;
  maxTotal: number;
  phones: number;
  maxPhones: number;
  laptops: number;
  maxLaptops: number;
}

export interface OwnerSessionInfo {
  ownerName: string;
  email: string;
  deviceId: string;
  limits: DeviceLimits;
  envPinActive?: boolean;
}

interface AuthStatusResponse {
  ownerName: string;
  pinConfigured: boolean;
  envPinActive: boolean;
  authenticated: boolean;
  email: string | null;
  deviceId: string | null;
  limits: DeviceLimits;
}

interface LoginResponse {
  token?: string;
  ownerName?: string;
  email?: string;
  deviceId?: string;
  code?: string;
  error?: string;
  manageToken?: string;
  devices?: RegisteredDeviceInfo[];
  limits?: DeviceLimits;
}

interface OwnerAuthGateProps {
  onAuthenticated: (session: OwnerSessionInfo) => void;
}

const AUTHORIZED_EMAILS = ['otsohaphilip@gmail.com', 'scanfordzion@gmail.com'];

export const OwnerAuthGate: React.FC<OwnerAuthGateProps> = ({ onAuthenticated }) => {
  const [checking, setChecking] = useState(true);
  const [pinConfigured, setPinConfigured] = useState(true);
  const [envPinActive, setEnvPinActive] = useState(false);
  const [ownerName, setOwnerName] = useState('Philip Otsoha');
  const [limits, setLimits] = useState<DeviceLimits>({
    total: 0,
    maxTotal: 3,
    phones: 0,
    maxPhones: 2,
    laptops: 0,
    maxLaptops: 1,
  });

  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [deviceKind, setDeviceKind] = useState<DeviceKind>(() => detectDeviceKind());
  const [deviceLabel, setDeviceLabel] = useState<string>(() =>
    getDefaultDeviceLabel(detectDeviceKind())
  );
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Device-limit revoke state (scoped short-lived manageToken held in JS state only)
  const [limitMode, setLimitMode] = useState(false);
  const [manageToken, setManageToken] = useState<string | null>(null);
  const [registeredDevices, setRegisteredDevices] = useState<RegisteredDeviceInfo[]>([]);

  const loadStatus = async () => {
    setChecking(true);
    setError('');
    const res = await safeFetchJson<AuthStatusResponse>('/api/auth/status', {}, 'OwnerAuthGate.loadStatus');
    if (res.ok && res.data) {
      setOwnerName(res.data.ownerName || 'Philip Otsoha');
      setPinConfigured(Boolean(res.data.pinConfigured));
      setEnvPinActive(Boolean(res.data.envPinActive));
      if (res.data.limits) setLimits(res.data.limits);
      if (res.data.authenticated && res.data.email && res.data.deviceId) {
        onAuthenticated({
          ownerName: res.data.ownerName || 'Philip Otsoha',
          email: res.data.email,
          deviceId: res.data.deviceId,
          limits: res.data.limits,
          envPinActive: res.data.envPinActive,
        });
        return;
      }
    } else if (res.error) {
      setError(res.error);
    }
    setChecking(false);
  };

  useEffect(() => {
    loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKindChange = (kind: DeviceKind) => {
    setDeviceKind(kind);
    setDeviceLabel((prev) => {
      if (!prev.trim() || prev === 'Owner Phone' || prev === 'Owner Laptop' || prev === 'Redmi Phone' || prev === 'Android Phone' || prev === 'Windows Laptop' || prev === 'Mac Laptop' || prev === 'Linux Laptop' || prev === 'iPhone') {
        return getDefaultDeviceLabel(kind);
      }
      return prev;
    });
  };

  const handlePinInput = (val: string, setter: (v: string) => void) => {
    const digitsOnly = val.replace(/\D/g, '').slice(0, 4);
    setter(digitsOnly);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError('Enter your authorized owner email address.');
      return;
    }
    if (!AUTHORIZED_EMAILS.includes(normalized)) {
      setError(
        `Unauthorized email address ("${normalized}"). Access is strictly restricted to Philip Otsoha’s approved owner emails.`
      );
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit numeric PIN (digits 0–9 only).');
      return;
    }
    if (!pinConfigured && pin !== confirmPin) {
      setError('Your two 4-digit PIN entries do not match.');
      return;
    }

    setBusy(true);
    try {
      const endpoint = pinConfigured ? '/api/auth/login' : '/api/auth/setup-pin';
      const bodyPayload = pinConfigured
        ? { email: normalized, pin, deviceId, deviceKind, deviceLabel }
        : { email: normalized, pin, confirmPin, deviceId, deviceKind, deviceLabel };

      const res = await safeFetchJson<LoginResponse>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify(bodyPayload),
        },
        'OwnerAuthGate.handleSubmit'
      );

      if (res.status === 409 && res.data?.code === 'DEVICE_LIMIT_REACHED') {
        setLimitMode(true);
        setManageToken(res.data.manageToken || null);
        setRegisteredDevices(Array.isArray(res.data.devices) ? res.data.devices : []);
        if (res.data.limits) setLimits(res.data.limits);
        setError(res.data.error || 'Device limit reached. Remove an existing device slot to continue.');
        return;
      }

      if (res.status === 409 && res.data?.code === 'PIN_SETUP_REQUIRED') {
        setPinConfigured(false);
        setError(res.data.error || 'Please set your 4-digit owner PIN first.');
        return;
      }

      if (!res.ok || !res.data?.token) {
        setError(res.error || 'Sign-in failed. Verify your email and 4-digit PIN.');
        return;
      }

      setAuthToken(res.data.token);
      setLimitMode(false);
      setManageToken(null);
      onAuthenticated({
        ownerName: res.data.ownerName || ownerName,
        email: res.data.email || normalized,
        deviceId: res.data.deviceId || deviceId,
        limits: res.data.limits || limits,
        envPinActive,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAndRetry = async (targetDeviceId: string) => {
    if (!manageToken) {
      setError('Device verification expired. Please enter your email and 4-digit PIN again.');
      setLimitMode(false);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const revokeRes = await safeFetchJson<{
        devices: RegisteredDeviceInfo[];
        limits: DeviceLimits;
      }>(
        '/api/auth/devices/revoke',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${manageToken}` },
          body: JSON.stringify({ deviceId: targetDeviceId }),
        },
        'OwnerAuthGate.handleRevokeAndRetry'
      );

      if (!revokeRes.ok || !revokeRes.data) {
        setError(revokeRes.error || 'Could not remove device slot.');
        return;
      }

      setRegisteredDevices(revokeRes.data.devices);
      setLimits(revokeRes.data.limits);
      setNotice('Device slot removed. Signing this device in…');

      // Now automatically retry login with the same verified email + PIN
      const loginRes = await safeFetchJson<LoginResponse>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            pin,
            deviceId,
            deviceKind,
            deviceLabel,
          }),
        },
        'OwnerAuthGate.handleRevokeAndRetry.login'
      );

      if (!loginRes.ok || !loginRes.data?.token) {
        setError(
          loginRes.error ||
            'Slot removed. Tap "Sign In" or remove another matching device type (max 2 phones, 1 laptop).'
        );
        if (loginRes.status === 409 && loginRes.data?.manageToken) {
          setManageToken(loginRes.data.manageToken);
        }
        return;
      }

      setAuthToken(loginRes.data.token);
      setLimitMode(false);
      setManageToken(null);
      onAuthenticated({
        ownerName: loginRes.data.ownerName || ownerName,
        email: loginRes.data.email || email.trim().toLowerCase(),
        deviceId: loginRes.data.deviceId || deviceId,
        limits: loginRes.data.limits || limits,
        envPinActive,
      });
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F5F2] p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6D1B2A] text-white">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <p className="text-sm font-semibold text-[#1D1819]">Checking owner access…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F7F5F2] px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#6D1B2A] text-[#FBF6EB] shadow-sm">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#6D1B2A]">KMTC DocFix</h1>
          <p className="mt-1 text-xs font-medium text-[#655B5D]">
            Private Owner Workspace · Sole Owner: <strong className="text-[#1D1819]">{ownerName}</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          {!limitMode ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-[#C5A059]/45 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#9B7B3C]" />
                <div>
                  {pinConfigured ? (
                    <span>
                      Restricted to authorized owner emails only. Device slots in use:{' '}
                      <strong className="font-mono">
                        {limits.phones}/{limits.maxPhones} phones · {limits.laptops}/{limits.maxLaptops} laptop
                      </strong>
                      .
                    </span>
                  ) : (
                    <span>
                      <strong>First-time Owner Setup:</strong> Enter your authorized email and choose your 4-digit numeric PIN. It is salted and hashed securely on the server.
                    </span>
                  )}
                </div>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
                  Authorized Owner Email
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter owner email address"
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none focus:ring-2 focus:ring-[#6D1B2A]/15"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
                  {pinConfigured ? '4-Digit Owner PIN' : 'Create 4-Digit Owner PIN'}
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  autoComplete={pinConfigured ? 'current-password' : 'new-password'}
                  required
                  value={pin}
                  onChange={(e) => handlePinInput(e.target.value, setPin)}
                  placeholder="••••"
                  className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-center font-mono text-2xl tracking-[0.6em] text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none focus:ring-2 focus:ring-[#6D1B2A]/15"
                />
              </label>

              {!pinConfigured && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
                    Confirm 4-Digit PIN
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    required
                    value={confirmPin}
                    onChange={(e) => handlePinInput(e.target.value, setConfirmPin)}
                    placeholder="••••"
                    className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-center font-mono text-2xl tracking-[0.6em] text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none focus:ring-2 focus:ring-[#6D1B2A]/15"
                  />
                </label>
              )}

              <div className="space-y-2 rounded-xl border border-stone-200 bg-[#FAF8F6] p-3">
                <span className="block text-[11px] font-semibold text-[#655B5D]">
                  Register This Device (Max 2 Phones + 1 Laptop)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleKindChange('phone')}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      deviceKind === 'phone'
                        ? 'border-[#6D1B2A] bg-[#6D1B2A] text-white'
                        : 'border-stone-200 bg-white text-[#655B5D]'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" /> Phone
                  </button>
                  <button
                    type="button"
                    onClick={() => handleKindChange('laptop')}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      deviceKind === 'laptop'
                        ? 'border-[#6D1B2A] bg-[#6D1B2A] text-white'
                        : 'border-stone-200 bg-white text-[#655B5D]'
                    }`}
                  >
                    <Laptop className="h-4 w-4" /> Laptop
                  </button>
                </div>
                <input
                  type="text"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  maxLength={60}
                  placeholder="Device label (e.g., Redmi Phone)"
                  className="min-h-[40px] w-full rounded-lg border border-stone-200 bg-white px-3 text-xs text-[#1D1819]"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#541420] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {pinConfigured ? 'Unlock KMTC DocFix' : 'Save 4-Digit PIN & Unlock'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                <p className="font-bold">Device Limit Reached — Access Blocked</p>
                <p className="mt-1 leading-relaxed">{error}</p>
                <p className="mt-1.5 font-mono text-[11px]">
                  Registered: {limits.phones}/{limits.maxPhones} Phones · {limits.laptops}/{limits.maxLaptops} Laptop · {limits.total}/{limits.maxTotal} Total
                </p>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[#655B5D]">
                  Remove a Device Slot to Continue
                </h2>
                {registeredDevices.map((d) => (
                  <div
                    key={d.deviceId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAF8F6] p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F6ECEE] text-[#6D1B2A]">
                        {d.kind === 'phone' ? (
                          <Smartphone className="h-4 w-4" />
                        ) : (
                          <Laptop className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#1D1819]">{d.label}</div>
                        <div className="truncate text-[11px] text-[#655B5D]">
                          {d.kind === 'phone' ? 'Phone' : 'Laptop'} · {d.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRevokeAndRetry(d.deviceId)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ))}
              </div>

              {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}

              <button
                type="button"
                onClick={() => {
                  setLimitMode(false);
                  setManageToken(null);
                  setError('');
                }}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#1D1819]"
              >
                Back to Sign-In
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] leading-relaxed text-[#655B5D]">
          Only <span className="font-mono">otsohaphilip@gmail.com</span> and{' '}
          <span className="font-mono">scanfordzion@gmail.com</span> are permitted. Max 3 devices (2 phones + 1 laptop).
        </p>
      </div>
    </div>
  );
};

interface DeviceManagerModalProps {
  session: OwnerSessionInfo;
  onLock: () => void;
  onClose: () => void;
}

export const DeviceManagerModal: React.FC<DeviceManagerModalProps> = ({
  session,
  onLock,
  onClose,
}) => {
  const [devices, setDevices] = useState<RegisteredDeviceInfo[]>([]);
  const [limits, setLimits] = useState<DeviceLimits>(session.limits);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  // Change PIN form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const loadDevices = async () => {
    setLoading(true);
    setError('');
    const res = await safeFetchJson<{
      devices: RegisteredDeviceInfo[];
      limits: DeviceLimits;
    }>('/api/auth/devices', {}, 'DeviceManagerModal.loadDevices');
    if (res.ok && res.data) {
      setDevices(res.data.devices);
      setLimits(res.data.limits);
    } else {
      setError(res.error || 'Could not load registered devices.');
    }
    setLoading(false);
  };

  useEffect(() => {
    loadDevices();
  }, []);

  const handleRevoke = async (targetId: string) => {
    setBusyId(targetId);
    setError('');
    setStatus('');
    const res = await safeFetchJson<{
      devices: RegisteredDeviceInfo[];
      limits: DeviceLimits;
    }>(
      '/api/auth/devices/revoke',
      {
        method: 'POST',
        body: JSON.stringify({ deviceId: targetId }),
      },
      'DeviceManagerModal.handleRevoke'
    );
    setBusyId(null);
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not remove device.');
      return;
    }
    if (targetId === session.deviceId) {
      clearAuthToken();
      onLock();
      return;
    }
    setDevices(res.data.devices);
    setLimits(res.data.limits);
    setStatus('Device slot revoked successfully.');
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('');
    if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) {
      setError('PINs must be exactly 4 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('New PIN entries do not match.');
      return;
    }
    setPinBusy(true);
    const res = await safeFetchJson<{ message?: string }>(
      '/api/auth/change-pin',
      {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin, confirmPin }),
      },
      'DeviceManagerModal.handleChangePin'
    );
    setPinBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not update 4-digit PIN.');
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setStatus(res.data?.message || '4-digit owner PIN updated.');
  };

  const handleSignOut = async () => {
    await safeFetchJson('/api/auth/logout', { method: 'POST' }, 'DeviceManagerModal.handleSignOut');
    clearAuthToken();
    onLock();
  };

  return (
    <ModalShell
      title="Owner Access & Devices"
      subtitle={`Signed in as ${session.ownerName} (${session.email})`}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" /> Lock & Sign Out
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white"
          >
            Done
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#C5A059]/45 bg-[#FBF6EB] p-3 text-center text-xs">
          <div>
            <div className="font-mono text-lg font-bold text-[#6D1B2A]">
              {limits.phones}/{limits.maxPhones}
            </div>
            <div className="text-[11px] text-[#543E14]">Phones</div>
          </div>
          <div>
            <div className="font-mono text-lg font-bold text-[#6D1B2A]">
              {limits.laptops}/{limits.maxLaptops}
            </div>
            <div className="text-[11px] text-[#543E14]">Laptop</div>
          </div>
          <div>
            <div className="font-mono text-lg font-bold text-[#6D1B2A]">
              {limits.total}/{limits.maxTotal}
            </div>
            <div className="text-[11px] text-[#543E14]">Total Slots</div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}
        {status && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {status}
          </div>
        )}

        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#655B5D]">
            Bound Devices
          </h3>
          {loading ? (
            <p className="py-4 text-center text-xs text-[#655B5D]">Loading registered devices…</p>
          ) : devices.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#655B5D]">No devices registered.</p>
          ) : (
            devices.map((d) => {
              const isCurrent = d.deviceId === session.deviceId;
              return (
                <div
                  key={d.deviceId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F6ECEE] text-[#6D1B2A]">
                      {d.kind === 'phone' ? (
                        <Smartphone className="h-4 w-4" />
                      ) : (
                        <Laptop className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[#1D1819]">{d.label}</span>
                        {isCurrent && (
                          <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            This device
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[#655B5D]">
                        {d.kind === 'phone' ? 'Phone' : 'Laptop'} · {d.email} · Last active{' '}
                        {new Date(d.lastSeenAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === d.deviceId}
                    onClick={() => handleRevoke(d.deviceId)}
                    className="min-h-[38px] shrink-0 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {busyId === d.deviceId ? 'Removing…' : isCurrent ? 'Revoke & Exit' : 'Revoke'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {!session.envPinActive && (
          <form
            onSubmit={handleChangePin}
            className="space-y-3 rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4"
          >
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#1D1819]">
              <KeyRound className="h-4 w-4 text-[#6D1B2A]" /> Change 4-Digit Owner PIN
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Current"
                className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-center font-mono text-sm tracking-widest"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="New PIN"
                className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-center font-mono text-sm tracking-widest"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Confirm"
                className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-center font-mono text-sm tracking-widest"
              />
            </div>
            <button
              type="submit"
              disabled={pinBusy}
              className="min-h-[42px] rounded-xl border border-[#6D1B2A] bg-white px-4 text-xs font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE] disabled:opacity-50"
            >
              {pinBusy ? 'Updating PIN…' : 'Update 4-Digit PIN'}
            </button>
          </form>
        )}
      </div>
    </ModalShell>
  );
};

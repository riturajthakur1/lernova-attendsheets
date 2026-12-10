'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Smartphone,
  UsersRound,
} from 'lucide-react';
import {
  ApiError,
  AuthSession,
  authRequest,
  dashboardPath,
  SignupDetails,
  useAuth,
} from '@/lib/auth-context-email';
import { getDeviceFingerprint } from '@/lib/deviceFingerprint';
import './AuthForm.css';

type Mode = 'login' | 'signup' | 'verify' | 'reset' | 'reset-code';
type Role = 'teacher' | 'student' | 'admin' | 'hod' | 'owner';

interface CodeResult {
  valid: boolean;
  kind: string;
  name: string;
  teacher_name?: string;
  institution_name?: string;
}

interface Approver {
  id: string;
  name: string;
  email: string;
  role: string;
}

function OtpFields({
  digits,
  onChange,
  disabled,
}: {
  digits: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  return (
    <div className="nt-auth-otp">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          aria-label={`Verification digit ${index + 1}`}
          value={digit}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]"
          maxLength={1}
          disabled={disabled}
          required
          onChange={(e) => {
            const value = e.target.value.replace(/\D/g, '').slice(-1);
            onChange(digits.map((item, i) => (i === index ? value : item)));
            if (value && index < 5) refs.current[index + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digit && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (pasted) {
              e.preventDefault();
              onChange(Array.from({ length: 6 }, (_, i) => pasted[i] || ''));
              refs.current[Math.min(pasted.length, 5)]?.focus();
            }
          }}
        />
      ))}
    </div>
  );
}

function PasswordField({
  label = 'Password',
  name,
  value,
  onChange,
  signup = false,
  placeholder,
  showHint = true,
  autoFocus = false,
}: {
  label?: string;
  name?: string;
  value: string;
  onChange: (val: string) => void;
  signup?: boolean;
  placeholder?: string;
  showHint?: boolean;
  autoFocus?: boolean;
}) {
  const [shown, setShown] = useState(false);

  return (
    <label className="nt-auth-field">
      <span>{label}</span>
      <span className="nt-auth-password-wrap">
        <input
          name={name}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={signup ? 'new-password' : 'current-password'}
          minLength={signup ? 10 : 1}
          maxLength={128}
          placeholder={placeholder}
          autoFocus={autoFocus}
          required
        />
        <button
          type="button"
          className="nt-auth-password-toggle"
          aria-label={shown ? 'Hide password' : 'Show password'}
          onClick={() => setShown((prev) => !prev)}
        >
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
      {signup && showHint && (
        <span className="nt-auth-hint">
          Use at least 10 characters. A unique passphrase works well.
        </span>
      )}
    </label>
  );
}

function roleDisplayName(role: Role): string {
  switch (role) {
    case 'teacher':
      return 'Teacher';
    case 'student':
      return 'Student';
    case 'hod':
      return 'Invited HOD';
    case 'admin':
      return 'Admin / HOD';
    case 'owner':
      return 'Owner';
  }
}

export function AuthExperience({
  institutionSetup = false,
  platform = false,
}: {
  institutionSetup?: boolean;
  platform?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const auth = useAuth();

  const [mode, setMode] = useState<Mode>(
    !platform && (institutionSetup || params.get('mode') === 'signup') ? 'signup' : 'login',
  );
  const [role, setRole] = useState<Role>(
    institutionSetup
      ? 'owner'
      : params.get('role') === 'student'
        ? 'student'
        : params.get('role') === 'hod'
          ? 'hod'
          : params.get('role') === 'admin'
            ? 'admin'
            : 'teacher',
  );
  const [join, setJoin] = useState(
    params.get('join') === 'true' || params.get('role') === 'hod',
  );
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);

  // Shared credentials & verification state
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [deviceConsent, setDeviceConsent] = useState(false);

  // Join / community code verification state
  const [code, setCode] = useState(params.get('code') || '');
  const [batchCode, setBatchCode] = useState('');
  const [verified, setVerified] = useState<CodeResult | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);

  // Role-specific signup fields
  const [ageBand, setAgeBand] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [designation, setDesignation] = useState('');

  // Institution setup fields
  const [institutionName, setInstitutionName] = useState('');
  const [instituteType, setInstituteType] = useState('College');
  const [country, setCountry] = useState('India');
  const [otherCountry, setOtherCountry] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [institutionPhone, setInstitutionPhone] = useState('');

  // OTP & password reset state
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resendWait, setResendWait] = useState(0);

  // Device approval state
  const pendingDevice = !!auth.user?.device_pending;
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [approverLoading, setApproverLoading] = useState(true);
  const [approverSearch, setApproverSearch] = useState('');
  const [approverId, setApproverId] = useState('');
  const [deviceReason, setDeviceReason] = useState('');
  const [deviceSent, setDeviceSent] = useState(false);

  // Request feedback state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isSignup = mode === 'signup';
  const instituteStudent = join && role === 'student';
  const needsCode = isSignup && !institutionSetup && (join || role === 'student' || role === 'hod');
  const totalSignupSteps = institutionSetup || (!join && role === 'teacher') ? 2 : 3;

  useEffect(() => {
    if (auth.user && !auth.user.device_pending && !auth.loading) {
      router.replace(dashboardPath(auth.user.role));
    }
  }, [auth.user, auth.loading, router]);

  useEffect(() => {
    if (resendWait <= 0) return;
    const timer = setTimeout(() => setResendWait((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendWait]);

  useEffect(() => {
    if (!pendingDevice) return;
    let active = true;
    authRequest<{ approvers: Approver[] }>('/enterprise/device-approvers')
      .then((data) => {
        if (active) setApprovers(data.approvers);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load approvers.');
      })
      .finally(() => {
        if (active) setApproverLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pendingDevice]);

  const changeMode = (next: Mode) => {
    setMode(next);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirmPassword('');
    if (next === 'signup') {
      setSignupStep(1);
    }
  };

  const changeRole = (next: Role) => {
    setRole(next);
    setVerified(null);
    setError('');
    if (isSignup) {
      setSignupStep(1);
    }
  };

  const switchSignupJoin = (nextJoin: boolean) => {
    setJoin(nextJoin);
    setRole('teacher');
    setVerified(null);
    setError('');
    setSuccess('');
    setSignupStep(1);
  };

  async function verifyCodeAndContinue(): Promise<boolean> {
    setCodeBusy(true);
    setError('');
    try {
      const payload = instituteStudent
        ? { department_code: code.trim(), batch_code: batchCode.trim(), role }
        : { code: code.trim(), role };
      const result = await authRequest<CodeResult>(
        '/enterprise/auth/code',
        { method: 'POST', body: JSON.stringify(payload) },
        false,
      );
      setVerified(result);
      return true;
    } catch (err) {
      setVerified(null);
      setError(err instanceof Error ? err.message : 'Unable to verify this code.');
      return false;
    } finally {
      setCodeBusy(false);
    }
  }

  async function handleStep1Submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (institutionSetup) {
      if (!institutionName.trim() || !address.trim() || !city.trim() || !stateRegion.trim() || !postalCode.trim()) {
        setError('Complete the institution details before continuing.');
        return;
      }
      if (country === 'Other' && !otherCountry.trim()) {
        setError('Enter your country name.');
        return;
      }
      setSignupStep(2);
      return;
    }

    if (needsCode) {
      if (verified) {
        setSignupStep(2);
        return;
      }
      if (code.trim().length < 4 || (instituteStudent && batchCode.trim().length < 4)) {
        setError(
          instituteStudent
            ? 'Enter both your Department Code and Batch Code.'
            : 'Enter a valid code to continue.',
        );
        return;
      }
      const ok = await verifyCodeAndContinue();
      if (ok) setSignupStep(2);
      return;
    }

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    setSignupStep(2);
  }

  async function submitSignup() {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (password !== confirmPassword) {
        throw new Error('The passwords do not match.');
      }
      if (needsCode && !verified) {
        throw new Error('Verify your code before creating an account.');
      }

      const details: SignupDetails = {};
      if (role === 'student') {
        if (!ageBand) throw new Error('Select your age group.');
        details.age_band = ageBand;
        if (ageBand === 'under18') {
          details.guardian_email = guardianEmail.trim();
        }
      }

      if (needsCode) {
        if (instituteStudent) {
          details.department_code = code.trim();
          details.batch_code = batchCode.trim();
        } else {
          details.join_code = code.trim();
        }
      }

      const profile: Record<string, unknown> = {};
      if (rollNumber.trim()) profile.roll_number = rollNumber.trim();
      if (employeeId.trim()) profile.employee_id = employeeId.trim();
      if (designation.trim()) profile.designation = designation.trim();
      details.profile = profile;

      if (institutionSetup) {
        details.institution_details = {
          name: institutionName.trim(),
          type: instituteType,
          address: [
            address.trim(),
            city.trim(),
            stateRegion.trim(),
            postalCode.trim(),
            country === 'Other' ? otherCountry.trim() : country,
          ]
            .filter(Boolean)
            .join(', '),
          ...(institutionPhone.trim() ? { phone: institutionPhone.trim() } : {}),
        };
      }

      const result = await auth.signup(
        email.trim(),
        password,
        name.trim(),
        institutionSetup ? 'owner' : role,
        details,
      );
      if (!result.success) throw new Error(result.message);

      setEmail(email.trim());
      setOtpDigits(['', '', '', '', '', '']);
      setMode('verify');
      setResendWait(30);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unable to complete your request.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStep2Submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (institutionSetup || !needsCode) {
      await submitSignup();
      return;
    }

    if (name.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    if (role === 'student') {
      if (!ageBand) {
        setError('Select your age group.');
        return;
      }
      if (ageBand === 'under18' && !guardianEmail.trim()) {
        setError("Enter your parent or lawful guardian's email.");
        return;
      }
    }
    setSignupStep(3);
  }

  async function handleStep3Submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitSignup();
  }

  async function handleLoginSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const device = role === 'student' ? await getDeviceFingerprint() : null;
      const session = await authRequest<AuthSession>(
        platform ? '/super-admin/login' : '/enterprise/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            role: platform ? 'super_admin' : role,
            remember_me: rememberMe,
            ...(device ? { device_id: device.id, device_info: device } : {}),
          }),
        },
        false,
      );
      auth.acceptSession(session, rememberMe);
      if (session.device_pending) {
        setApproverLoading(true);
        return;
      }
      router.replace(dashboardPath(session.user.role));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unable to sign in.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await auth.verifyEmail(email.trim(), otpDigits.join(''));
      if (!result.success) throw new Error(result.message);
      router.replace(dashboardPath(result.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify this code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetRequestSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const target = email.trim();
      const result = await auth.requestPasswordReset(target);
      if (!result.success) throw new Error(result.message);
      setResetEmail(target);
      setResetCode('');
      setPassword('');
      setConfirmPassword('');
      setMode('reset-code');
      setSuccess(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetConfirmSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (password !== confirmPassword) {
        throw new Error('The passwords do not match.');
      }
      const result = await auth.resetPassword(resetEmail, resetCode.trim(), password);
      if (!result.success) throw new Error(result.message);
      setMode('login');
      setPassword('');
      setConfirmPassword('');
      setSuccess(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError('');
    try {
      const result = await auth.resendVerificationCode(email.trim());
      if (!result.success) throw new Error(result.message);
      setSuccess(result.message);
      setResendWait(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend the code.');
    } finally {
      setBusy(false);
    }
  }

  async function deviceRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const info = await getDeviceFingerprint();
      await authRequest('/enterprise/devices/request', {
        method: 'POST',
        body: JSON.stringify({
          approver_id: approverId,
          reason: deviceReason.trim(),
          device_id: info.id,
          device_info: info,
        }),
      });
      setDeviceSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send this request.');
    } finally {
      setBusy(false);
    }
  }

  async function leaveDevice() {
    setBusy(true);
    setError('');
    try {
      await auth.logout();
      setApproverLoading(true);
      setDeviceSent(false);
      setMode('login');
      setPassword('');
      setSuccess('Sign in again after your device is approved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign out. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const getHeading = (): { primary: string; secondary: string; helper?: string } => {
    if (pendingDevice) {
      return {
        primary: 'Approve your new device',
        secondary: 'Teacher or admin review required',
        helper:
          'Your account is verified. Select an approver so you can open your workspace on this device.',
      };
    }
    if (mode === 'verify') {
      return {
        primary: 'Check your inbox',
        secondary: 'Verify your email',
        helper: `Enter the six-digit code sent to ${email}.`,
      };
    }
    if (mode === 'reset') {
      return {
        primary: 'Forgot your password?',
        secondary: 'Reset via email code',
        helper: 'Enter your account email and we will send a six-digit reset code.',
      };
    }
    if (mode === 'reset-code') {
      return {
        primary: 'Choose a new password',
        secondary: 'Confirm your reset code',
        helper: `Enter the code sent to ${resetEmail}.`,
      };
    }
    if (institutionSetup) {
      return {
        primary: 'Lernova: for institutions.',
        secondary: 'Create your institution',
      };
    }
    if (isSignup) {
      if (join) {
        return {
          primary: 'Lernova: join your campus.',
          secondary: 'Join an existing institute',
        };
      }
      return {
        primary: 'Lernova: precision attendance.',
        secondary: 'Create your account',
      };
    }
    if (platform) {
      return {
        primary: 'Lernova: platform control.',
        secondary: 'Platform administrator sign in',
      };
    }
    if (role === 'admin') {
      return {
        primary: 'Lernova: campus governance.',
        secondary: 'Sign in to your institution',
      };
    }
    return {
      primary: 'Lernova: precision attendance.',
      secondary: 'Sign in to your workspace',
    };
  };

  const heading = getHeading();
  const verifiedLabel = verified?.institution_name || verified?.teacher_name || verified?.name;

  const step1Tip = () => {
    if (join) {
      if (role === 'hod') {
        return 'Department admins need an owner-issued invitation code. Use the email address that received your invite.';
      }
      if (role === 'student') {
        return 'Ask your administrator for your Department and Batch codes. Matching course classes are joined automatically.';
      }
      return 'Use the institute or department code shared by your institution. This links you without creating a new campus.';
    }
    if (role === 'student') {
      return 'Ask your individual teacher for their Teacher Code. You can join classes with Class Codes after verification.';
    }
    return 'Use your institutional or teaching email so it is easy for your classes and team to recognize you on Lernova.';
  };

  const codeInputsBlock = (
    <>
      <label className="nt-auth-field">
        <span>
          {role === 'hod'
            ? 'Owner-issued invitation code'
            : instituteStudent
              ? 'Department code'
              : join
                ? 'Institute or department code'
                : 'Teacher code'}
        </span>
        <input
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setVerified(null);
          }}
          maxLength={60}
          autoComplete="off"
          placeholder={instituteStudent ? 'Enter department code' : 'Enter your code'}
          disabled={busy || codeBusy}
          required
        />
      </label>

      {instituteStudent && (
        <label className="nt-auth-field">
          <span>Batch code</span>
          <input
            value={batchCode}
            onChange={(e) => {
              setBatchCode(e.target.value);
              setVerified(null);
            }}
            maxLength={60}
            autoComplete="off"
            placeholder="Enter batch code"
            disabled={busy || codeBusy}
            required
          />
        </label>
      )}

      {verified && (
        <div className="nt-auth-verified-box" role="status">
          <CheckCircle2 size={16} />
          <div>
            <strong>{verifiedLabel}</strong>
            <span>
              {role === 'hod'
                ? 'Owner invitation verified.'
                : instituteStudent
                  ? 'Department and batch verified. Classes will be added automatically.'
                  : 'Code verified. Your account will link automatically.'}
            </span>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="nt-auth-shell">
      <div className="nt-auth-topbar">
        <Link href="/" className="nt-auth-back-link">
          <ArrowLeft size={14} />
          Back to Lernova
        </Link>
      </div>

      <main className="nt-auth-stage">
        <section className="nt-auth-card" aria-labelledby="nt-auth-title">
          <div className="nt-auth-brand">
            <Link href="/" className="nt-auth-brand-link" aria-label="Lernova Attendsheets home">
              <Image src="/logo.png" alt="Lernova" width={38} height={38} priority />
            </Link>
          </div>

          <header className="nt-auth-heading">
            <h1 id="nt-auth-title">{heading.primary}</h1>
            <p className="nt-auth-subhead">{heading.secondary}</p>
            {heading.helper && <p className="nt-auth-helper-copy">{heading.helper}</p>}
          </header>

          {error && (
            <div className="nt-auth-alert error" role="alert">
              {error}
            </div>
          )}
          {success && (
            <div className="nt-auth-alert success" role="status">
              {success}
            </div>
          )}
          {auth.sessionError && !error && (
            <div className="nt-auth-alert info" role="status">
              {auth.sessionError}
            </div>
          )}

          {pendingDevice ? (
            <div className="nt-auth-step-body">
              {deviceSent ? (
                <div className="nt-auth-alert success compact" role="status">
                  Your request is pending review. Once approved, sign in again from this device.
                </div>
              ) : (
                <form className="nt-auth-form" onSubmit={deviceRequest}>
                  <fieldset className="nt-auth-fieldset" disabled={busy}>
                    <label className="nt-auth-field">
                      <span>Find your approver</span>
                      <input
                        value={approverSearch}
                        onChange={(e) => setApproverSearch(e.target.value)}
                        placeholder="Search by name or email"
                        maxLength={120}
                      />
                    </label>
                    <label className="nt-auth-field">
                      <span>Teacher or department admin</span>
                      <select
                        value={approverId}
                        onChange={(e) => setApproverId(e.target.value)}
                        required
                        disabled={busy || approverLoading}
                      >
                        <option value="">
                          {approverLoading ? 'Loading eligible approvers…' : 'Select an approver'}
                        </option>
                        {approvers
                          .filter((p) =>
                            `${p.name} ${p.email}`
                              .toLowerCase()
                              .includes(approverSearch.toLowerCase()),
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} · {p.email}
                            </option>
                          ))}
                      </select>
                    </label>
                    {!approverLoading && approvers.length === 0 && (
                      <div className="nt-auth-alert info compact">
                        No eligible approver is linked to your account. Contact your institution or
                        the teacher you joined.
                      </div>
                    )}
                    <label className="nt-auth-field">
                      <span>Why do you need this device?</span>
                      <textarea
                        value={deviceReason}
                        onChange={(e) => setDeviceReason(e.target.value)}
                        minLength={10}
                        maxLength={1000}
                        rows={3}
                        placeholder="Briefly explain why you are signing in from a new device"
                        required
                      />
                    </label>
                    <button
                      type="submit"
                      className="nt-auth-primary"
                      disabled={busy || approvers.length === 0}
                    >
                      {busy ? 'Sending request…' : 'Request device approval'}
                    </button>
                  </fieldset>
                </form>
              )}
              <button
                type="button"
                className="nt-auth-secondary"
                onClick={leaveDevice}
                disabled={busy}
              >
                Return to sign in
              </button>
            </div>
          ) : mode === 'verify' ? (
            <div className="nt-auth-step-body">
              <form className="nt-auth-form" onSubmit={handleVerifySubmit}>
                <fieldset className="nt-auth-fieldset" disabled={busy}>
                  <OtpFields digits={otpDigits} onChange={setOtpDigits} disabled={busy} />
                  <div className="nt-auth-tip">
                    <strong>Verification email sent</strong> to <b>{email}</b>. The code expires in
                    10 minutes.
                  </div>
                  <button
                    type="submit"
                    className="nt-auth-primary"
                    disabled={busy || otpDigits.join('').length < 6}
                  >
                    {busy ? 'Please wait…' : 'Verify email'}
                  </button>
                </fieldset>
              </form>
              <div className="nt-auth-footer">
                <div className="nt-auth-action-row">
                  <button
                    type="button"
                    className="nt-auth-text-btn"
                    onClick={resend}
                    disabled={busy || resendWait > 0}
                  >
                    {resendWait > 0 ? `Resend code in ${resendWait}s` : 'Resend verification code'}
                  </button>
                  <button
                    type="button"
                    className="nt-auth-text-btn"
                    onClick={() => {
                      setMode('signup');
                      setSignupStep(needsCode ? 2 : 1);
                      setError('');
                      setSuccess('');
                    }}
                    disabled={busy}
                  >
                    Use a different email
                  </button>
                </div>
              </div>
            </div>
          ) : mode === 'reset' ? (
            <div className="nt-auth-step-body">
              <form className="nt-auth-form" onSubmit={handleResetRequestSubmit}>
                <fieldset className="nt-auth-fieldset" disabled={busy}>
                  <label className="nt-auth-field">
                    <span>Email address</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={254}
                      placeholder="name@institution.edu"
                      autoFocus
                      required
                    />
                  </label>
                  <button type="submit" className="nt-auth-primary" disabled={busy}>
                    {busy ? 'Sending code…' : 'Send reset code'}
                  </button>
                </fieldset>
              </form>
              <div className="nt-auth-footer">
                <button
                  type="button"
                  className="nt-auth-text-btn"
                  onClick={() => changeMode('login')}
                >
                  Back to sign in
                </button>
              </div>
            </div>
          ) : mode === 'reset-code' ? (
            <div className="nt-auth-step-body">
              <form className="nt-auth-form" onSubmit={handleResetConfirmSubmit}>
                <fieldset className="nt-auth-fieldset" disabled={busy}>
                  <label className="nt-auth-field">
                    <span>Reset code</span>
                    <input
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      minLength={6}
                      maxLength={6}
                      placeholder="000000"
                      autoFocus
                      required
                    />
                  </label>
                  <PasswordField
                    signup
                    label="New password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Minimum 10 characters"
                  />
                  <PasswordField
                    signup
                    showHint={false}
                    label="Confirm password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="Re-enter your new password"
                  />
                  <button type="submit" className="nt-auth-primary" disabled={busy}>
                    {busy ? 'Resetting…' : 'Reset password'}
                  </button>
                </fieldset>
              </form>
              <div className="nt-auth-footer">
                <button
                  type="button"
                  className="nt-auth-text-btn"
                  onClick={() => changeMode('login')}
                >
                  Back to sign in
                </button>
              </div>
            </div>
          ) : mode === 'login' ? (
            <div className="nt-auth-step-body">
              <form className="nt-auth-form" onSubmit={handleLoginSubmit}>
                <fieldset className="nt-auth-fieldset" disabled={busy}>
                  <label className="nt-auth-field">
                    <span>Email</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={254}
                      placeholder="name@institution.edu"
                      required
                    />
                  </label>
                  <PasswordField
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Enter your password"
                  />
                  <div className="nt-auth-row-between">
                    <label className="nt-auth-check">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      className="nt-auth-text-btn"
                      onClick={() => changeMode('reset')}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <button type="submit" className="nt-auth-primary" disabled={busy}>
                    {busy ? 'Signing in…' : 'Sign in'}
                  </button>
                </fieldset>
              </form>

              {!platform && (
                <>
                  <div className="nt-auth-divider">sign in as</div>
                  <div className="nt-auth-role-grid cols-3" role="group" aria-label="Sign in role">
                    {(
                      [
                        ['teacher', 'Teacher', UsersRound],
                        ['student', 'Student', GraduationCap],
                        ['admin', 'Admin / HOD', Building2],
                      ] as const
                    ).map(([id, label, Icon]) => (
                      <button
                        key={id}
                        type="button"
                        className="nt-auth-role-tile"
                        aria-pressed={role === id}
                        onClick={() => changeRole(id)}
                      >
                        <Icon size={18} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  {role === 'admin' && (
                    <div className="nt-auth-invite-note">
                      <span>Invited to a department?</span>
                      <button
                        type="button"
                        className="nt-auth-text-btn"
                        onClick={() => {
                          setJoin(true);
                          setRole('hod');
                          setVerified(null);
                          setSignupStep(1);
                          changeMode('signup');
                        }}
                      >
                        Accept invitation
                      </button>
                    </div>
                  )}

                  <div className="nt-auth-footer">
                    <div className="nt-auth-footer-links">
                      <span>
                        New to Lernova?{' '}
                        <button
                          type="button"
                          className="nt-auth-text-btn"
                          onClick={() => {
                            setJoin(false);
                            setRole('teacher');
                            setVerified(null);
                            setSignupStep(1);
                            changeMode('signup');
                          }}
                        >
                          Create an account
                        </button>
                      </span>
                      <span>
                        Have an institute code?{' '}
                        <button
                          type="button"
                          className="nt-auth-text-btn"
                          onClick={() => {
                            setJoin(true);
                            setRole('teacher');
                            setVerified(null);
                            setSignupStep(1);
                            changeMode('signup');
                          }}
                        >
                          Join existing institute
                        </button>
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Signup flows: Create account, Join existing institute, or Institution setup */
            <>
              {signupStep === 1 && (
                <form className="nt-auth-form nt-auth-step-body" onSubmit={handleStep1Submit}>
                  <fieldset className="nt-auth-fieldset" disabled={busy || codeBusy}>
                    {!institutionSetup && (
                      <>
                        <div className="nt-auth-segment" role="tablist" aria-label="Account type">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={!join}
                            onClick={() => switchSignupJoin(false)}
                          >
                            Create account
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={join}
                            onClick={() => switchSignupJoin(true)}
                          >
                            Join institute
                          </button>
                        </div>

                        <div
                          className={`nt-auth-role-grid ${join ? 'cols-3' : 'cols-2'}`}
                          role="group"
                          aria-label="Your role"
                        >
                          {(join
                            ? ([
                                ['teacher', 'Teacher', UsersRound],
                                ['student', 'Student', GraduationCap],
                                ['hod', 'Invited HOD', Building2],
                              ] as const)
                            : ([
                                ['teacher', 'Teacher', UsersRound],
                                ['student', 'Student', GraduationCap],
                              ] as const)
                          ).map(([id, label, Icon]) => (
                            <button
                              key={id}
                              type="button"
                              className="nt-auth-role-tile"
                              aria-pressed={role === id}
                              onClick={() => changeRole(id)}
                            >
                              <Icon size={18} />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}

                    {institutionSetup ? (
                      <>
                        <label className="nt-auth-field">
                          <span>Institution name</span>
                          <input
                            value={institutionName}
                            onChange={(e) => setInstitutionName(e.target.value)}
                            maxLength={120}
                            autoComplete="organization"
                            placeholder="e.g. St. Xavier's College"
                            required
                          />
                        </label>
                        <div className="nt-auth-field-row">
                          <label className="nt-auth-field">
                            <span>Institution type</span>
                            <select
                              value={instituteType}
                              onChange={(e) => setInstituteType(e.target.value)}
                            >
                              <option>College</option>
                              <option>School</option>
                              <option>University</option>
                              <option>Training institute</option>
                              <option>Other</option>
                            </select>
                          </label>
                          <label className="nt-auth-field">
                            <span>Country</span>
                            <select value={country} onChange={(e) => setCountry(e.target.value)}>
                              <option>India</option>
                              <option>United States</option>
                              <option>United Kingdom</option>
                              <option>United Arab Emirates</option>
                              <option>Canada</option>
                              <option>Australia</option>
                              <option>Other</option>
                            </select>
                          </label>
                        </div>
                        {country === 'Other' && (
                          <label className="nt-auth-field">
                            <span>Country name</span>
                            <input
                              value={otherCountry}
                              onChange={(e) => setOtherCountry(e.target.value)}
                              maxLength={80}
                              required
                            />
                          </label>
                        )}
                        <label className="nt-auth-field">
                          <span>Institution address</span>
                          <input
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            maxLength={120}
                            autoComplete="street-address"
                            required
                          />
                        </label>
                        <div className="nt-auth-field-row">
                          <label className="nt-auth-field">
                            <span>City</span>
                            <input
                              value={city}
                              onChange={(e) => setCity(e.target.value)}
                              maxLength={60}
                              autoComplete="address-level2"
                              required
                            />
                          </label>
                          <label className="nt-auth-field">
                            <span>
                              {country === 'United Kingdom'
                                ? 'County'
                                : country === 'India'
                                  ? 'State / union territory'
                                  : 'State / region'}
                            </span>
                            <input
                              value={stateRegion}
                              onChange={(e) => setStateRegion(e.target.value)}
                              maxLength={60}
                              autoComplete="address-level1"
                              required
                            />
                          </label>
                        </div>
                        <div className="nt-auth-field-row">
                          <label className="nt-auth-field">
                            <span>
                              {country === 'India'
                                ? 'PIN code'
                                : country === 'United States'
                                  ? 'ZIP code'
                                  : 'Postal code'}
                            </span>
                            <input
                              value={postalCode}
                              onChange={(e) => setPostalCode(e.target.value)}
                              maxLength={16}
                              autoComplete="postal-code"
                              pattern={country === 'India' ? '[0-9]{6}' : undefined}
                              required
                            />
                          </label>
                          <label className="nt-auth-field">
                            <span>Institution phone</span>
                            <input
                              type="tel"
                              value={institutionPhone}
                              onChange={(e) => setInstitutionPhone(e.target.value)}
                              maxLength={30}
                              autoComplete="tel"
                            />
                          </label>
                        </div>
                        <div className="nt-auth-tip">
                          Your institution starts with Standard workspace limits. Contact Lernova
                          for manual plan activation or custom plans.
                        </div>
                      </>
                    ) : needsCode ? (
                      <>
                        {codeInputsBlock}
                        <div className="nt-auth-tip">
                          <strong>Tip:</strong> {step1Tip()}
                        </div>
                      </>
                    ) : (
                      <>
                        <label className="nt-auth-field">
                          <span>Work or campus email</span>
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            maxLength={254}
                            placeholder="name@institution.edu"
                            required
                          />
                        </label>
                        <div className="nt-auth-tip">
                          <strong>Tip:</strong> {step1Tip()}
                        </div>
                      </>
                    )}

                    <button type="submit" className="nt-auth-primary" disabled={busy || codeBusy}>
                      {codeBusy
                        ? 'Checking code…'
                        : needsCode && !verified
                          ? 'Verify & continue'
                          : 'Continue'}
                    </button>
                  </fieldset>
                </form>
              )}

              {signupStep === 2 && (
                <form className="nt-auth-form nt-auth-step-body" onSubmit={handleStep2Submit}>
                  <div className="nt-auth-step-bar">
                    <div className="nt-auth-step-left">
                      <button
                        type="button"
                        className="nt-auth-step-back"
                        onClick={() => {
                          setError('');
                          setSignupStep(1);
                        }}
                      >
                        <ArrowLeft size={14} />
                        Back
                      </button>
                      {institutionSetup ? (
                        <span className="nt-auth-pill" title={institutionName}>
                          <span className="nt-auth-pill-text">{institutionName}</span>
                        </span>
                      ) : needsCode && verifiedLabel ? (
                        <span className="nt-auth-pill nt-auth-pill-verified" title={verifiedLabel}>
                          <CheckCircle2 size={13} />
                          <span className="nt-auth-pill-text">{verifiedLabel}</span>
                        </span>
                      ) : (
                        <span className="nt-auth-pill" title={`${roleDisplayName(role)} · ${email}`}>
                          <span className="nt-auth-pill-text">
                            {roleDisplayName(role)} · {email}
                          </span>
                        </span>
                      )}
                    </div>
                    <span className="nt-auth-step-count">Step 2 of {totalSignupSteps}</span>
                  </div>

                  <fieldset className="nt-auth-fieldset" disabled={busy}>
                    <label className="nt-auth-field">
                      <span>{institutionSetup ? 'Owner’s full name' : 'Full name'}</span>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        minLength={2}
                        maxLength={120}
                        autoComplete="name"
                        placeholder="Enter your full name"
                        autoFocus
                        required
                      />
                    </label>

                    {(institutionSetup || needsCode) && (
                      <label className="nt-auth-field">
                        <span>Email address</span>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                          maxLength={254}
                          placeholder="name@institution.edu"
                          required
                        />
                        {role === 'hod' && (
                          <span className="nt-auth-hint">
                            Use the email address that received your owner invitation.
                          </span>
                        )}
                      </label>
                    )}

                    {needsCode && role === 'student' && (
                      <>
                        <label className="nt-auth-field">
                          <span>Your age group</span>
                          <select
                            required
                            value={ageBand}
                            onChange={(e) => setAgeBand(e.target.value)}
                          >
                            <option value="">Choose your age group</option>
                            <option value="adult">18 or older</option>
                            <option value="under18">Under 18</option>
                          </select>
                        </label>
                        {ageBand === 'under18' && (
                          <>
                            <label className="nt-auth-field">
                              <span>Parent or lawful guardian’s email</span>
                              <input
                                type="email"
                                value={guardianEmail}
                                onChange={(e) => setGuardianEmail(e.target.value)}
                                maxLength={254}
                                placeholder="guardian@example.com"
                                required
                              />
                            </label>
                            <div className="nt-auth-tip">
                              Your parent or guardian must complete{' '}
                              <Link
                                className="nt-auth-text-link"
                                href="/guardian-consent"
                                target="_blank"
                              >
                                Guardian consent
                              </Link>{' '}
                              before signup completes.
                            </div>
                          </>
                        )}
                        {join && (
                          <label className="nt-auth-field">
                            <span>Roll / admission number (optional)</span>
                            <input
                              value={rollNumber}
                              onChange={(e) => setRollNumber(e.target.value)}
                              maxLength={80}
                              placeholder="Optional"
                            />
                          </label>
                        )}
                      </>
                    )}

                    {join && (role === 'teacher' || role === 'hod') && (
                      <div className="nt-auth-field-row">
                        <label className="nt-auth-field">
                          <span>Employee ID (optional)</span>
                          <input
                            value={employeeId}
                            onChange={(e) => setEmployeeId(e.target.value)}
                            maxLength={100}
                            placeholder="Optional"
                          />
                        </label>
                        <label className="nt-auth-field">
                          <span>Designation (optional)</span>
                          <input
                            value={designation}
                            onChange={(e) => setDesignation(e.target.value)}
                            maxLength={100}
                            placeholder="Optional"
                          />
                        </label>
                      </div>
                    )}

                    {(institutionSetup || !needsCode) && (
                      <>
                        <PasswordField
                          signup
                          label="Password"
                          value={password}
                          onChange={setPassword}
                          placeholder="Minimum 10 characters"
                        />
                        <PasswordField
                          signup
                          showHint={false}
                          label="Confirm password"
                          value={confirmPassword}
                          onChange={setConfirmPassword}
                          placeholder="Re-enter your password"
                        />
                        <label className="nt-auth-check">
                          <input
                            type="checkbox"
                            checked={termsAccepted}
                            onChange={(e) => setTermsAccepted(e.target.checked)}
                            required
                          />
                          <span>
                            I agree to the{' '}
                            <Link className="nt-auth-text-link" href="/terms" target="_blank">
                              Terms of Service
                            </Link>{' '}
                            and have read the{' '}
                            <Link className="nt-auth-text-link" href="/privacy" target="_blank">
                              Privacy Policy
                            </Link>
                            .
                          </span>
                        </label>
                      </>
                    )}

                    <button type="submit" className="nt-auth-primary" disabled={busy}>
                      {busy
                        ? 'Please wait…'
                        : institutionSetup
                          ? 'Create institution'
                          : !needsCode
                            ? 'Create account'
                            : 'Continue'}
                      {!busy && needsCode && !institutionSetup && <ArrowRight size={15} />}
                    </button>
                  </fieldset>
                </form>
              )}

              {signupStep === 3 && needsCode && !institutionSetup && (
                <form className="nt-auth-form nt-auth-step-body" onSubmit={handleStep3Submit}>
                  <div className="nt-auth-step-bar">
                    <div className="nt-auth-step-left">
                      <button
                        type="button"
                        className="nt-auth-step-back"
                        onClick={() => {
                          setError('');
                          setSignupStep(2);
                        }}
                      >
                        <ArrowLeft size={14} />
                        Back
                      </button>
                      <span className="nt-auth-pill" title={`${roleDisplayName(role)} · ${email}`}>
                        <span className="nt-auth-pill-text">
                          {roleDisplayName(role)} · {email}
                        </span>
                      </span>
                    </div>
                    <span className="nt-auth-step-count">Step 3 of {totalSignupSteps}</span>
                  </div>

                  <fieldset className="nt-auth-fieldset" disabled={busy}>
                    <PasswordField
                      signup
                      label="Password"
                      value={password}
                      onChange={setPassword}
                      placeholder="Minimum 10 characters"
                      autoFocus
                    />
                    <PasswordField
                      signup
                      showHint={false}
                      label="Confirm password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      placeholder="Re-enter your password"
                    />

                    {role === 'student' && (
                      <label className="nt-auth-check nt-auth-check-soft">
                        <input
                          type="checkbox"
                          checked={deviceConsent}
                          onChange={(e) => setDeviceConsent(e.target.checked)}
                          required
                        />
                        <span>
                          <Smartphone size={14} className="nt-auth-inline-icon" />
                          I allow this device to be registered for attendance verification. New
                          devices require approval.
                        </span>
                      </label>
                    )}

                    <label className="nt-auth-check">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        required
                      />
                      <span>
                        I agree to the{' '}
                        <Link className="nt-auth-text-link" href="/terms" target="_blank">
                          Terms of Service
                        </Link>{' '}
                        and have read the{' '}
                        <Link className="nt-auth-text-link" href="/privacy" target="_blank">
                          Privacy Policy
                        </Link>
                        .
                      </span>
                    </label>

                    <button type="submit" className="nt-auth-primary" disabled={busy}>
                      {busy
                        ? 'Please wait…'
                        : role === 'hod'
                          ? 'Accept invitation'
                          : 'Create account'}
                    </button>
                  </fieldset>
                </form>
              )}

              <div className="nt-auth-footer">
                <div className="nt-auth-footer-links">
                  <span>
                    Existing user?{' '}
                    <Link
                      className="nt-auth-text-btn"
                      href="/auth"
                      onClick={() => {
                        setJoin(false);
                        setRole('teacher');
                        changeMode('login');
                      }}
                    >
                      Log in
                    </Link>
                  </span>
                  {!institutionSetup && (
                    <span>
                      Starting a new institution?{' '}
                      <Link className="nt-auth-text-btn" href="/onboarding">
                        Create an institution
                      </Link>
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          {!platform && (
            <p className="nt-auth-legal">
              By continuing, you acknowledge that you understand and agree to the{' '}
              <Link href="/terms" target="_blank">
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link href="/privacy" target="_blank">
                Privacy Policy
              </Link>
              .
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

export function AuthForm() {
  return <AuthExperience />;
}

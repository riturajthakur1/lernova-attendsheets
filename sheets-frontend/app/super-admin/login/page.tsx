import { Suspense } from 'react';
import { AuthExperience } from '../../components/AuthForm';
export default function PlatformLogin(){return <Suspense fallback={<div className="ln-loading">Loading sign in…</div>}><AuthExperience platform/></Suspense>}

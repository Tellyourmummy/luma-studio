'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ReviewMode } from '@/components/Review';

/** /validation : tous les contenus à valider ; /validation?batch=<id> : ceux d'un batch. */
function Validation() {
  const router = useRouter();
  const batch = useSearchParams().get('batch');
  return <ReviewMode key={batch ?? 'tous'} batchId={batch} onExit={() => router.push(batch ? `/batchs/${batch}` : '/batchs')} />;
}
export default function Page() {
  return <Suspense fallback={null}><Validation /></Suspense>;
}

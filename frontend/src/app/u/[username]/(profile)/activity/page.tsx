import { ProfileActivity } from '@/components/profile-activity';
import type { Metadata } from 'next';

interface ProfileActivityPageProps {
  params: Promise<{ username: string }>;
}

export async function generateMetadata({
  params,
}: ProfileActivityPageProps): Promise<Metadata> {
  const { username } = await params;
  return {
    title: `Activity · @${username} · Aperture`,
    description: `Public activity by @${username} on Aperture.`,
  };
}

export default async function ProfileActivityPage({
  params,
}: ProfileActivityPageProps) {
  const { username } = await params;
  return <ProfileActivity username={username} />;
}

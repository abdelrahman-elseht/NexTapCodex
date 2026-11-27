export type InvitationEmail = {
  email: string;
  token: string;
  invitationId: string;
};

export type InvitationDeliveryEnvironment = {
  RESEND_API_KEY?: string;
  OWNER_INVITATION_FROM?: string;
};

export async function sendOwnerInvitation(
  env: InvitationDeliveryEnvironment,
  invitation: InvitationEmail,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.OWNER_INVITATION_FROM) return false;

  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
      "idempotency-key": `owner-invitation-${invitation.invitationId}`,
    },
    body: JSON.stringify({
      from: env.OWNER_INVITATION_FROM,
      to: [invitation.email],
      subject: "Your NexTap staff invitation",
      text: `Your NexTap invitation code is:\n\n${invitation.token}\n\nSign in with this email, then enter the code in the owner workspace. The code expires in seven days.`,
    }),
  });
  return response.ok;
}

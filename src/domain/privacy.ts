import type {
  AgeTier,
  FriendRelation,
  RaceChatMessageForClient,
  RaceChatMessageInput,
  ReportPayload,
} from './types.ts';

export const ALLOWED_PRIVATE_EMOJIS = ['👋', '👏', '🎯', '🚀', '🌿', '⚡', '🏆', '📚'] as const;

export function canJoinPublicMatchmaking(ageTier: AgeTier): boolean {
  return ageTier === 'adult';
}

export function canJoinPrivateRoom(
  ageTier: AgeTier,
  roomParticipantIds: string[],
  relations: FriendRelation[]
): { allowed: boolean; reason?: string } {
  if (ageTier === 'adult') {
    return { allowed: true };
  }
  const acceptedNonBlocked = new Set(
    relations
      .filter((r) => r.status === 'accepted' && !r.blocked)
      .map((r) => r.userId)
  );
  for (const pid of roomParticipantIds) {
    if (!acceptedNonBlocked.has(pid)) {
      return {
        allowed: false,
        reason:
          'Contas menores de 18 anos só podem entrar em salas privadas onde todos os participantes são amigos aceitos e não bloqueados.',
      };
    }
  }
  return { allowed: true };
}

export function canUsePrivateEmojiChat(ageTier: AgeTier, ageTierSelfDeclared: boolean): boolean {
  return ageTier === 'adult' && ageTierSelfDeclared;
}

export function isValidPrivateEmoji(emoji: string): boolean {
  return (ALLOWED_PRIVATE_EMOJIS as readonly string[]).includes(emoji);
}

/**
 * Server-authoritative redaction rule:
 * Messages sent by adults to under18 recipients appear ONLY as "Jogador #N",
 * with text = null, senderId = null, senderPseudonym = null.
 * The client consumes only this pre-redacted payload.
 */
export function redactRaceChatForRecipient(
  message: RaceChatMessageInput,
  recipientAgeTier: AgeTier,
  blockedUserIds: ReadonlySet<string>
): RaceChatMessageForClient | null {
  if (blockedUserIds.has(message.senderId)) {
    return null;
  }

  if (recipientAgeTier === 'under18' && message.senderAgeTier === 'adult') {
    return {
      id: message.id,
      roomId: message.roomId,
      slotNumber: message.slotNumber,
      senderDisplay: `Jogador #${message.slotNumber}`,
      redacted: true,
      text: null,
      senderId: null,
      senderPseudonym: null,
      sentAtMs: message.sentAtMs,
    };
  }

  return {
    id: message.id,
    roomId: message.roomId,
    slotNumber: message.slotNumber,
    senderDisplay: message.senderPseudonym,
    redacted: false,
    text: message.text,
    senderId: message.senderId,
    senderPseudonym: message.senderPseudonym,
    sentAtMs: message.sentAtMs,
  };
}

export function validateReportPayload(payload: ReportPayload): {
  valid: boolean;
  error?: string;
} {
  if (!payload.targetUserId && payload.targetSlotNumber === null) {
    return { valid: false, error: 'Informe o identificador do participante ou vaga.' };
  }
  if (!payload.context || payload.context.trim().length < 4) {
    return { valid: false, error: 'Descreva brevemente o contexto da denúncia.' };
  }
  return { valid: true };
}

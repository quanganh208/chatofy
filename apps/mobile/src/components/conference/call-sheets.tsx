/**
 * The call's sheets, one open at a time: the roster, the chat, the transcript, captions
 * and sound, and the invite QR code. On a phone these are what web shows beside the
 * grid (roster and chat) or in a popover (captions and sound, the QR code).
 */

import type { Translate } from '@chatofy/i18n';
import type { CallPreferences } from '@/conference/call-preferences';
import type { PreJoinChoice } from '@/conference/pre-join-choice';
import type { TranscriptEntry } from '@/conference/transcript-fold';
import type { UseConferenceReturn } from '@/conference/use-conference-native';
import { ChatPanel } from './chat-panel';
import { InviteQrSheet } from './invite-qr-sheet';
import { ListeningSheet } from './listening-sheet';
import { ParticipantSheet } from './participant-sheet';
import { TranscriptSheet } from './transcript-sheet';

export type CallSheet = 'roster' | 'chat' | 'transcript' | 'listening' | 'qr';

interface CallSheetsProps {
  t: Translate;
  open: CallSheet | null;
  onClose: () => void;
  conference: UseConferenceReturn;
  choice: PreJoinChoice;
  transcript: TranscriptEntry[];
  inviteUrl: string;
  onShare: () => void;
  callPrefs: CallPreferences;
  onCallPrefs: (patch: Partial<CallPreferences>) => void;
}

export function CallSheets({
  t,
  open,
  onClose,
  conference,
  choice,
  transcript,
  inviteUrl,
  onShare,
  callPrefs,
  onCallPrefs,
}: CallSheetsProps) {
  return (
    <>
      <ParticipantSheet
        t={t}
        visible={open === 'roster'}
        selfName={choice.displayName}
        selfLanguage={choice.sourceLanguage}
        localMuted={conference.localMuted}
        localVideoEnabled={conference.localVideoEnabled}
        peers={conference.peers}
        onClose={onClose}
      />
      <TranscriptSheet
        t={t}
        visible={open === 'transcript'}
        entries={transcript}
        onClose={onClose}
      />
      <ChatPanel
        t={t}
        visible={open === 'chat'}
        messages={conference.messages}
        mySocketId={conference.mySocketId}
        onSend={conference.sendChat}
        {...(conference.chatNotice ? { notice: conference.chatNotice } : {})}
        onClose={onClose}
      />
      <ListeningSheet
        t={t}
        visible={open === 'listening'}
        prefs={callPrefs}
        onChange={onCallPrefs}
        onClose={onClose}
      />
      <InviteQrSheet
        t={t}
        visible={open === 'qr'}
        url={inviteUrl}
        onShare={onShare}
        onClose={onClose}
      />
    </>
  );
}

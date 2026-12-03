import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  formatTimestamp,
  postThreadMessage,
  subscribeThreadMessages,
} from '../../lib/firestoreService.ts';
import type { ThreadMessage } from '../../types/marketplace.ts';

export function ThreadPanel({
  parentType,
  parentId,
  senderRole,
  title = 'Conversation',
}: {
  parentType: 'requests' | 'orders';
  parentId: string;
  senderRole: 'customer' | 'provider';
  title?: string;
}) {
  const { user, userPublic } = useAuth();
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const unsub = subscribeThreadMessages(parentType, parentId, setMessages);
    return () => unsub();
  }, [parentType, parentId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !userPublic || !body.trim()) return;
    setSending(true);
    try {
      await postThreadMessage(
        parentType,
        parentId,
        { uid: user.uid, displayName: userPublic.displayName },
        senderRole,
        body
      );
      setBody('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
        {title}
      </div>
      <div className="p-3 space-y-2.5 max-h-56 overflow-y-auto bg-slate-50/40">
        {messages.length === 0 ? (
          <div className="text-xs text-slate-500 text-center py-4">
            No messages yet. Start the conversation below.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === user?.uid;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                    mine
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  <div className={`font-semibold text-[11px] mb-0.5 ${mine ? 'text-emerald-100' : 'text-slate-500'}`}>
                    {m.senderName} · {m.senderRole}
                  </div>
                  <div className="whitespace-pre-wrap break-words">{m.body}</div>
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                  {formatTimestamp(m.createdAt)}
                </span>
              </div>
            );
          })
        )}
      </div>
      <form onSubmit={(e) => void handleSend(e)} className="p-2.5 border-t border-slate-200 flex gap-2 bg-white">
        <input
          type="text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={1000}
          placeholder="Write a message…"
          className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
        />
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </div>
  );
}

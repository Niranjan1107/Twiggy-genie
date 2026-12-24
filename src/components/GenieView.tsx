import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Plus,
  Minus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  ShoppingBag,
  X,
  CheckCircle2,
  MapPin,
  Clock,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../lib/api.ts';
import type {
  CartView,
  ChatMessage,
  ConversationSummary,
  OrderPreview,
  OrderRecord,
  ToolTraceEntry,
  UserProfile,
} from '../types.ts';
import { EmptyCartArt, VegMark } from './CuisineArt.tsx';
import { OrderCelebration } from './OrderCelebration.tsx';

interface GenieViewProps {
  profile: UserProfile | null;
  cart: CartView | null;
  initialPrompt: string | null;
  onConsumeInitialPrompt: () => void;
  onCartUpdated: (cart: CartView) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  latestOrderUpdate: { orderId: string; status: string; note: string } | null;
}

const STARTER_PROMPTS = [
  'Find vegetarian food under ₹300.',
  'Show me food without peanuts.',
  'Find spicy South Indian dishes.',
  'Suggest food for two people.',
  'Mujhe South Indian dinner chahiye 350 ke andar',
];

function getActivityLabel(traces: ToolTraceEntry[]): string {
  const active = [...traces].reverse().find((t) => t.summary === 'Running...');
  const name = active?.name ?? traces[traces.length - 1]?.name;
  switch (name) {
    case 'search_restaurants':
      return 'Searching restaurants...';
    case 'get_menu':
      return 'Checking dietary restrictions...';
    case 'add_to_cart':
      return 'Preparing your cart...';
    case 'view_cart':
      return 'Reviewing your cart...';
    case 'preview_order':
      return 'Building your order preview...';
    case 'place_order':
      return 'Confirming your order...';
    case 'track_order':
      return 'Checking live order status...';
    case 'cancel_order':
      return 'Updating your order...';
    default:
      return 'Understanding your preferences...';
  }
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-bold text-[#17233B]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-[#F5EFE6] px-1.5 py-0.5 font-mono text-[12px] text-[#17233B]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function renderAssistantContent(content: string): React.ReactNode {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Section heading (e.g. ### Top Picks)
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${i}`} className="pt-1 text-sm font-extrabold text-[#17233B]">
          {renderInlineFormatted(headingMatch[1])}
        </p>
      );
      i++;
      continue;
    }

    // Numbered list group (e.g. 1. Dish — Restaurant ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; main: string; details: string[] }> = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const numMatch = cur.match(/^(\d+)[.)]\s+(.+)$/);
        if (numMatch) {
          items.push({ num: numMatch[1], main: numMatch[2], details: [] });
          i++;
          continue;
        }
        // Attach indented bullet/detail lines to the preceding numbered item
        if (
          items.length > 0 &&
          cur &&
          (/^[-*•]\s+/.test(cur) || /^\s{2,}/.test(lines[i]))
        ) {
          items[items.length - 1].details.push(cur.replace(/^[-*•]\s+/, ''));
          i++;
          continue;
        }
        if (!cur && i + 1 < lines.length && /^\d+[.)]\s+/.test(lines[i + 1].trim())) {
          i++;
          continue;
        }
        break;
      }

      blocks.push(
        <ol key={`ol-${i}`} className="space-y-2">
          {items.map((item, idx) => (
            <li
              key={`${item.num}-${idx}`}
              className="flex items-start gap-2.5 rounded-xl border border-[#EAE5DE] bg-[#FFF9F2]/75 px-3 py-2.5"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FFE7D5] text-[11px] font-extrabold text-[#D95514] tabular-nums">
                {item.num}
              </span>
              <div className="min-w-0 flex-1 space-y-1 text-[13px] leading-snug text-[#17233B]">
                <p>{renderInlineFormatted(item.main)}</p>
                {item.details.length > 0 && (
                  <ul className="space-y-0.5 text-xs text-[#687386]">
                    {item.details.map((d, di) => (
                      <li key={di} className="leading-snug">
                        {renderInlineFormatted(d)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Bullet list group (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const bullets: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        bullets.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 pl-1">
          {bullets.map((b, bi) => (
            <li key={bi} className="flex items-start gap-2 text-[13.5px] leading-relaxed">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F26722]" />
              <span className="min-w-0 flex-1">{renderInlineFormatted(b)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Regular paragraph line(s)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^#{1,3}\s+/.test(cur) ||
        /^\d+[.)]\s+/.test(cur) ||
        /^[-*•]\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="whitespace-pre-line leading-relaxed">
        {renderInlineFormatted(paraLines.join('\n'))}
      </p>
    );
  }

  return <div className="space-y-2.5 break-words">{blocks}</div>;
}

export const GenieView: React.FC<GenieViewProps> = ({
  profile,
  cart,
  initialPrompt,
  onConsumeInitialPrompt,
  onCartUpdated,
  onOrderPlaced,
  onToast,
  latestOrderUpdate,
}) => {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveTraces, setLiveTraces] = useState<ToolTraceEntry[]>([]);
  const [liveText, setLiveText] = useState('');
  const [expandedTrace, setExpandedTrace] = useState<string | null>(null);

  const [pendingPreview, setPendingPreview] = useState<OrderPreview | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [highValueAck, setHighValueAck] = useState(false);
  const [hvStep1Confirmed, setHvStep1Confirmed] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [celebrationKey, setCelebrationKey] = useState(0);

  useEffect(() => {
    setHvStep1Confirmed(false);
    setHighValueAck(false);
  }, [pendingPreview?.confirmationId]);

  // Voice Ordering (Web Speech API STT + TTS)
  const [listening, setListening] = useState(false);
  const [voiceReplyOn, setVoiceReplyOn] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const speakText = (text: string) => {
    if (!voiceReplyOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*#`]/g, '').slice(0, 420));
    utter.lang = 'en-IN';
    utter.rate = 1.03;
    window.speechSynthesis.speak(utter);
  };

  const loadConversations = async () => {
    try {
      const data = await apiFetch<{ conversations: ConversationSummary[] }>(
        '/api/genie/conversations',
        { requireAuth: true }
      );
      setConversations(data.conversations);
      if (data.conversations.length > 0 && !activeConvId) {
        await openConversation(data.conversations[0].id);
      }
    } catch {
      // Non-fatal on initial load
    }
  };

  const openConversation = async (convId: string) => {
    setActiveConvId(convId);
    try {
      const data = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/genie/conversations/${encodeURIComponent(convId)}/messages`,
        { requireAuth: true }
      );
      setMessages(data.messages);
      const lastWithPreview = [...data.messages].reverse().find((m) => m.previewData);
      if (lastWithPreview?.previewData) {
        setPendingPreview(lastWithPreview.previewData);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load conversation.');
    }
  };

  const startNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setLiveTraces([]);
    setLiveText('');
    setPendingPreview(null);
    setPreviewModalOpen(false);
    setHighValueAck(false);
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveText, liveTraces]);

  // G3: Push live order status updates directly into the chat feed
  useEffect(() => {
    if (!latestOrderUpdate) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `sse_${Date.now()}`,
        role: 'assistant',
        content: `Live order update (${latestOrderUpdate.orderId}): Status is now **${latestOrderUpdate.status.replaceAll('_', ' ')}**. ${latestOrderUpdate.note}`,
      },
    ]);
  }, [latestOrderUpdate?.orderId, latestOrderUpdate?.status]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;

    setInput('');
    setStreaming(true);
    setLiveTraces([]);
    setLiveText('');

    const optimisticUser: ChatMessage = {
      id: `tmp_u_${Date.now()}`,
      role: 'user',
      content: text,
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Please sign in to chat with Genie.');

      const res = await fetch('/api/genie/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          conversationId: activeConvId ?? undefined,
          message: text,
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({ error: 'Genie request failed.' }));
        throw new Error(errBody.error || 'Genie request failed.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let accumulatedText = '';
      const tracesAcc: ToolTraceEntry[] = [];
      let latestPreview: OrderPreview | null = null;
      let resolvedConvId = activeConvId;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const lines = chunk.split('\n');
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (currentEvent === 'conversation') {
            resolvedConvId = payload.conversationId;
            setActiveConvId(payload.conversationId);
          } else if (currentEvent === 'tool_start') {
            const pending: ToolTraceEntry = {
              id: payload.id,
              name: payload.name,
              args: payload.args,
              status: 'ok',
              summary: 'Running...',
              durationMs: 0,
            };
            tracesAcc.push(pending);
            setLiveTraces([...tracesAcc]);
          } else if (currentEvent === 'tool_end') {
            const idx = tracesAcc.findIndex((t) => t.id === payload.id);
            if (idx >= 0) tracesAcc[idx] = payload;
            else tracesAcc.push(payload);
            setLiveTraces([...tracesAcc]);
            if (payload.name === 'place_order' && payload.status === 'ok') {
              setCelebrationKey((k) => k + 1);
            }
          } else if (currentEvent === 'cart_update') {
            onCartUpdated(payload as CartView);
          } else if (currentEvent === 'preview_update') {
            latestPreview = payload as OrderPreview;
            setPendingPreview(latestPreview);
            setHighValueAck(false);
          } else if (currentEvent === 'text_delta') {
            accumulatedText += payload.text ?? '';
            setLiveText(accumulatedText);
          } else if (currentEvent === 'error') {
            throw new Error(payload.message || 'Genie error');
          } else if (currentEvent === 'done') {
            const finalReply = payload.reply || accumulatedText;
            setMessages((prev) => [
              ...prev,
              {
                id: `asst_${Date.now()}`,
                role: 'assistant',
                content: finalReply,
                toolTraces: payload.toolTraces ?? tracesAcc,
                previewData: payload.previewData ?? latestPreview,
              },
            ]);
            setLiveText('');
            setLiveTraces([]);
            speakText(finalReply);
          }
        }
      }

      if (resolvedConvId) {
        const listRes = await apiFetch<{ conversations: ConversationSummary[] }>(
          '/api/genie/conversations',
          { requireAuth: true }
        );
        setConversations(listRes.conversations);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong with Genie.';
      onToast('error', msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `I ran into a hiccup while checking that: ${msg}\n\nPlease try again or refine your request.`,
        },
      ]);
      setLiveText('');
      setLiveTraces([]);
    } finally {
      setStreaming(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !streaming) {
      const prompt = initialPrompt;
      onConsumeInitialPrompt();
      void sendMessage(prompt);
    }
  }, [initialPrompt]);

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      onToast('info', 'Voice input requires a browser supporting Speech Recognition (e.g. Chrome/Edge).');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput(transcript);
        void sendMessage(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const updateCartQty = async (dishId: string, quantity: number) => {
    try {
      const updated = await apiFetch<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ quantity }),
      });
      onCartUpdated(updated);
      setPendingPreview(null);
      setPreviewModalOpen(false);
      setHighValueAck(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update cart.');
    }
  };

  const handleClearCart = async () => {
    try {
      const updated = await apiFetch<CartView>('/api/cart', {
        method: 'DELETE',
        requireAuth: true,
      });
      onCartUpdated(updated);
      setPendingPreview(null);
      setPreviewModalOpen(false);
      setHighValueAck(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not clear cart.');
    }
  };

  const handleCreatePreview = async () => {
    setPreviewBusy(true);
    try {
      const preview = await apiFetch<OrderPreview>('/api/orders/preview', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({}),
      });
      setPendingPreview(preview);
      setHighValueAck(false);
      setPreviewModalOpen(true);
      onToast('info', 'Order preview generated. Review and confirm to place it.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not preview order.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!pendingPreview) return;
    if (pendingPreview.requiresHighValueConfirm && !highValueAck) {
      onToast('error', 'Please check the high-value confirmation box first.');
      return;
    }
    setPlacingOrder(true);
    try {
      if (pendingPreview.requiresHighValueConfirm && !hvStep1Confirmed) {
        await apiFetch<{ confirmationId: string; highValueConfirmed: boolean }>(
          '/api/orders/confirm-high-value',
          {
            method: 'POST',
            requireAuth: true,
            body: JSON.stringify({
              confirmationId: pendingPreview.confirmationId,
            }),
          }
        );
        setHvStep1Confirmed(true);
        setHighValueAck(false);
        onToast('info', 'Step 1 of 2 recorded. Re-confirm once more to place this high-value order.');
        return;
      }

      const res = await apiFetch<{ order: OrderRecord }>('/api/orders', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          confirmationId: pendingPreview.confirmationId,
          confirmHighValue: pendingPreview.requiresHighValueConfirm ? highValueAck : false,
        }),
      });
      onOrderPlaced(res.order);
      setCelebrationKey((k) => k + 1);
      setPendingPreview(null);
      setPreviewModalOpen(false);
      setHighValueAck(false);
      setHvStep1Confirmed(false);
      setMobileCartOpen(false);
      const emptyCart = await apiFetch<CartView>('/api/cart', { requireAuth: true });
      onCartUpdated(emptyCart);
      setMessages((prev) => [
        ...prev,
        {
          id: `placed_${Date.now()}`,
          role: 'assistant',
          content: `Simulated order **${res.order.id}** placed at **${res.order.restaurantName}** for ₹${res.order.totalAmount}. Status updates will appear live here as the kitchen simulator progresses.`,
        },
      ]);
      onToast('success', 'Simulated order placed!');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const renderTraces = (traces?: ToolTraceEntry[]) => {
    if (!traces || traces.length === 0) return null;
    return (
      <div className="mb-2.5 space-y-1.5">
        {traces.map((t) => {
          const isOpen = expandedTrace === t.id;
          return (
            <div
              key={t.id}
              className="overflow-hidden rounded-xl border border-[#EAE5DE] bg-white/90 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <button
                type="button"
                onClick={() => setExpandedTrace(isOpen ? null : t.id)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#FFF9F2]"
              >
                <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#17233B]">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#687386]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[#687386]" />
                  )}
                  {t.name}
                  {t.summary === 'Running...' && (
                    <Loader2 className="h-3 w-3 animate-spin text-[#F26722]" />
                  )}
                </span>
                <span
                  className={`truncate rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    t.status === 'blocked'
                      ? 'bg-red-50 text-red-700'
                      : t.status === 'error'
                        ? 'bg-red-50 text-red-700'
                        : t.summary === 'Running...'
                          ? 'bg-[#FFE7D5] text-[#D95514]'
                          : 'bg-[#EAF7F3] text-[#13866B]'
                  }`}
                >
                  {t.summary}
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-[#F5EFE6] bg-[#FFF9F2] px-3 py-2.5 font-mono text-[11px] text-[#687386]">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#687386]">
                    MCP Arguments
                  </p>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-white p-2 border border-[#EAE5DE]">
                    {JSON.stringify(t.args, null, 2)}
                  </pre>
                  {t.durationMs > 0 && (
                    <p className="mt-1.5 text-[10px] text-[#687386] tabular-nums">
                      Duration: {t.durationMs} ms · Status: {t.status}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderCartBody = () => (
    <>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#17233B]">
          <ShoppingBag className="h-4 w-4 text-[#F26722]" />
          Your Cart
          {cart && cart.itemCount > 0 && (
            <span className="rounded-md bg-[#FFE7D5] px-1.5 py-0.5 text-[11px] font-bold text-[#D95514] tabular-nums">
              {cart.itemCount}
            </span>
          )}
        </h2>
        {cart && cart.items.length > 0 && (
          <button
            onClick={() => void handleClearCart()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#687386] transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-[#D6D3CD] bg-[#FFF9F2]/70 px-4 py-8 text-center">
          <EmptyCartArt className="h-24 w-24" />
          <p className="mt-3 text-sm font-bold text-[#17233B]">Your plate is empty</p>
          <p className="mt-1 text-xs leading-relaxed text-[#687386]">
            Ask Genie for a craving or add safe dishes from Explore to get started.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col gap-4">
          <div className="rounded-xl border border-[#EAE5DE] bg-[#FFF9F2] px-3 py-2.5 text-xs">
            <p className="font-bold text-[#17233B]">{cart.restaurant?.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[#687386] tabular-nums">
              <Clock className="h-3 w-3 text-[#13866B]" />
              {cart.restaurant?.city} · {cart.etaMinutes} min ETA
            </p>
          </div>

          <div className="divide-y divide-[#F5EFE6]">
            {cart.items.map((item) => (
              <div
                key={item.dishId}
                className="animate-fade-in-up flex items-center justify-between gap-2 py-3"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <div className="mt-0.5">
                    <VegMark vegType={item.vegType} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#17233B]">{item.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#687386] tabular-nums">
                      ₹{item.unitPrice} × {item.quantity} ={' '}
                      <span className="font-semibold text-[#17233B]">₹{item.lineTotal}</span>
                    </p>
                  </div>
                </div>
                <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#EAE5DE] bg-[#FFF9F2] px-1.5 py-1">
                  <button
                    onClick={() => void updateCartQty(item.dishId, item.quantity - 1)}
                    className="rounded p-0.5 text-[#17233B] hover:bg-white"
                    aria-label={`Remove one ${item.name}`}
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-4 text-center text-xs font-bold tabular-nums">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => void updateCartQty(item.dishId, item.quantity + 1)}
                    className="rounded p-0.5 text-[#17233B] hover:bg-white"
                    aria-label={`Add one ${item.name}`}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 rounded-xl border border-[#EAE5DE] bg-[#FFF9F2]/70 p-3.5 text-xs text-[#687386] tabular-nums">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-medium text-[#17233B]">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery fee</span>
              <span className="font-medium text-[#17233B]">₹{cart.deliveryFee}</span>
            </div>
            <div className="flex justify-between">
              <span>Taxes (5% GST)</span>
              <span className="font-medium text-[#17233B]">₹{cart.taxes}</span>
            </div>
            <div className="flex justify-between border-t border-[#EAE5DE] pt-2 text-sm font-extrabold text-[#17233B]">
              <span>Total payable</span>
              <span>₹{cart.totalAmount}</span>
            </div>
          </div>

          <button
            onClick={() => {
              if (pendingPreview) setPreviewModalOpen(true);
              else void handleCreatePreview();
            }}
            disabled={previewBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F26722] px-4 py-3 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#D95514] active:scale-[0.98] disabled:opacity-60"
          >
            {previewBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {pendingPreview ? 'Review order preview & confirm' : 'Checkout & verify safety'}
          </button>
        </div>
      )}

      {/* Compact inline status card when a preview is ready */}
      {pendingPreview && !previewModalOpen && (
        <div className="mt-4 rounded-xl border border-[#13866B]/30 bg-[#EAF7F3] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#13866B]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Order preview ready
          </div>
          <p className="mt-1 text-[11px] text-[#334155] tabular-nums">
            Total ₹{pendingPreview.totalAmount} · ETA {pendingPreview.etaMinutes} min
          </p>
          <button
            onClick={() => setPreviewModalOpen(true)}
            className="mt-2.5 w-full rounded-lg bg-[#13866B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46] transition-colors"
          >
            Open confirmation modal
          </button>
        </div>
      )}
    </>
  );

  return (
    <div className="mx-auto grid h-[calc(100vh-65px)] max-w-[1440px] grid-cols-1 lg:grid-cols-12">
      {/* Left: Conversations & Guardrail Summary */}
      <aside className="hidden flex-col border-r border-[#EAE5DE] bg-white p-4 lg:col-span-3 lg:flex">
        <button
          onClick={startNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#17233B] px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-[#F26722]"
        >
          <Plus className="h-3.5 w-3.5" /> New Genie order
        </button>

        {profile && (
          <div className="mt-4 rounded-xl border border-[#EAE5DE] bg-[#FFF9F2] p-3 text-xs text-[#687386]">
            <p className="flex items-center gap-1.5 font-bold text-[#17233B]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#13866B]" />
              Active safety rules
            </p>
            <p className="mt-1.5 font-medium text-[#334155]">
              {profile.city} · {profile.diet.toUpperCase()} · ₹{profile.defaultBudget}
            </p>
            <p className="mt-0.5 text-[11px]">
              Blocked:{' '}
              {profile.allergens.length > 0 ? profile.allergens.join(', ') : 'No allergens set'}
            </p>
          </div>
        )}

        <div className="mt-5 flex-1 space-y-1 overflow-y-auto">
          <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#687386]">
            Recent chats
          </p>
          {conversations.length === 0 ? (
            <p className="px-2 text-xs text-[#94A3B8]">No saved chats yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => void openConversation(c.id)}
                className={`w-full truncate rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  activeConvId === c.id
                    ? 'bg-[#FFE7D5] font-bold text-[#D95514]'
                    : 'text-[#687386] hover:bg-[#FFF9F2] hover:text-[#17233B]'
                }`}
              >
                {c.title}
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Center: Streaming Chat */}
      <main className="flex min-h-0 flex-col bg-[#FFF9F2] lg:col-span-6">
        <div className="flex items-center justify-between gap-2 border-b border-[#EAE5DE] bg-white px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFE7D5] text-[#F26722]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-[#17233B]">Twiggy Genie Assistant</h1>
              <p className="text-[11px] text-[#687386]">
                English & Hinglish · Voice ready · Live MCP trace
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceReplyOn((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                voiceReplyOn
                  ? 'border-[#13866B]/40 bg-[#EAF7F3] text-[#13866B]'
                  : 'border-[#EAE5DE] text-[#687386] hover:text-[#17233B]'
              }`}
              title="Toggle spoken replies"
            >
              {voiceReplyOn ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{voiceReplyOn ? 'Voice on' : 'Voice off'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#17233B] lg:hidden"
              aria-label="Open cart"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#F26722]" />
              <span className="tabular-nums">{cart?.itemCount ?? 0}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {messages.length === 0 && !streaming && (
            <div className="animate-fade-in-up mx-auto max-w-lg py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFE7D5] text-[#F26722] shadow-sm">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-[#17233B]">
                What are you craving today?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#687386]">
                Ask naturally in English or Hinglish. Genie checks your diet, allergens, budget, and delivery ETA using live backend tools.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => void sendMessage(p)}
                    className="rounded-xl border border-[#EAE5DE] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#F26722] hover:text-[#F26722]"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`animate-fade-in-up flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`max-w-[90%] ${msg.role === 'user' ? '' : 'w-full'}`}>
                {msg.role === 'assistant' && renderTraces(msg.toolTraces)}
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                    msg.role === 'user'
                      ? 'whitespace-pre-wrap bg-[#17233B] text-white'
                      : 'border border-[#EAE5DE] bg-white text-[#17233B]'
                  }`}
                >
                  {msg.role === 'assistant'
                    ? renderAssistantContent(msg.content)
                    : msg.content}
                </div>
              </div>
            </div>
          ))}

          {streaming && (
            <div className="animate-fade-in-up flex justify-start">
              <div className="w-full max-w-[90%]">
                {/* Human-friendly AI activity status */}
                <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-[#FFE7D5] px-3 py-1.5 text-xs font-semibold text-[#D95514]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{getActivityLabel(liveTraces)}</span>
                </div>
                {renderTraces(liveTraces)}
                <div className="rounded-2xl border border-[#EAE5DE] bg-white px-4 py-3 text-sm leading-relaxed text-[#17233B] shadow-sm">
                  {liveText ? (
                    renderAssistantContent(liveText)
                  ) : (
                    <div className="flex items-center gap-1.5 py-1" aria-label="Genie is typing">
                      <span className="typing-dot h-2 w-2 rounded-full bg-[#F26722]" />
                      <span
                        className="typing-dot h-2 w-2 rounded-full bg-[#F26722]"
                        style={{ animationDelay: '0.18s' }}
                      />
                      <span
                        className="typing-dot h-2 w-2 rounded-full bg-[#F26722]"
                        style={{ animationDelay: '0.36s' }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input bar with compact chips */}
        <div className="border-t border-[#EAE5DE] bg-white p-3.5">
          {messages.length > 0 && !streaming && (
            <div className="no-scrollbar mb-2.5 flex gap-1.5 overflow-x-auto">
              {STARTER_PROMPTS.slice(0, 4).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void sendMessage(p)}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-[#EAE5DE] bg-[#FFF9F2] px-2.5 py-1 text-[11px] font-medium text-[#687386] transition-colors hover:border-[#F26722] hover:text-[#F26722]"
                >
                  {p}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                listening
                  ? 'border-[#F26722] bg-[#FFE7D5] text-[#F26722]'
                  : 'border-[#D6D3CD] bg-white text-[#687386] hover:border-[#17233B] hover:text-[#17233B]'
              }`}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in English or Hinglish..."
              disabled={streaming}
              className="flex-1 rounded-xl border border-[#D6D3CD] px-4 py-2.5 text-sm text-[#17233B] placeholder:text-[#94A3B8] focus:border-[#F26722] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#F26722] px-4 text-xs font-bold text-white transition-all hover:bg-[#D95514] active:scale-[0.98] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </div>
      </main>

      {/* Right: Desktop Live Cart Sidebar */}
      <aside className="hidden flex-col overflow-y-auto border-l border-[#EAE5DE] bg-white p-4 lg:col-span-3 lg:flex">
        {renderCartBody()}
      </aside>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="animate-fade-in fixed inset-0 z-50 flex justify-end bg-[#17233B]/45 backdrop-blur-[2px] lg:hidden">
          <div className="animate-modal-in flex h-full w-full max-w-sm flex-col overflow-y-auto bg-white p-5 shadow-2xl">
            <div className="mb-3 flex justify-end">
              <button
                onClick={() => setMobileCartOpen(false)}
                className="rounded-lg p-1.5 text-[#687386] hover:bg-[#FFF9F2] hover:text-[#17233B]"
                aria-label="Close cart"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderCartBody()}
          </div>
        </div>
      )}

      {/* Order Preview & Explicit Confirmation Modal */}
      {pendingPreview && previewModalOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#17233B]/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
        >
          <div className="animate-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#EAE5DE] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#13866B]">
                  <ShieldCheck className="h-4 w-4" />
                  Backend safety preview verified
                </span>
                <h2
                  id="preview-modal-title"
                  className="mt-1 text-xl font-extrabold text-[#17233B]"
                >
                  Confirm your order
                </h2>
              </div>
              <button
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-xl p-1.5 text-[#687386] hover:bg-[#FFF9F2] hover:text-[#17233B]"
                aria-label="Close order preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[#EAE5DE] bg-[#FFF9F2] p-3.5 text-xs">
              <p className="font-bold text-[#17233B]">{pendingPreview.restaurant?.name}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[#687386]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F26722]" />
                {pendingPreview.deliveryAddress}, {pendingPreview.city}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[#687386] tabular-nums">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#13866B]" />
                Estimated arrival: {pendingPreview.etaMinutes} min
              </p>
            </div>

            <div className="mt-4 divide-y divide-[#F5EFE6] text-xs">
              {pendingPreview.items.map((item) => (
                <div key={item.dishId} className="flex items-center justify-between py-2 tabular-nums">
                  <span className="text-[#334155]">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="font-semibold text-[#17233B]">₹{item.lineTotal}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1 border-t border-[#EAE5DE] pt-3 text-xs text-[#687386] tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{pendingPreview.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span>₹{pendingPreview.deliveryFee}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes (5% GST)</span>
                <span>₹{pendingPreview.taxes}</span>
              </div>
              <div className="flex justify-between pt-2 text-base font-extrabold text-[#17233B]">
                <span>Total payable</span>
                <span>₹{pendingPreview.totalAmount}</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#EAF7F3] px-3 py-2 text-[11px] text-[#13866B]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                Checked diet ({pendingPreview.guardrailsPassed.diet.toUpperCase()}) & allergens (
                {pendingPreview.guardrailsPassed.checkedAllergens.length > 0
                  ? pendingPreview.guardrailsPassed.checkedAllergens.join(', ')
                  : 'none declared'}
                )
              </span>
            </div>

            <p className="mt-2 font-mono text-[10px] text-[#687386] break-all">
              Confirmation ID: {pendingPreview.confirmationId} · Expires{' '}
              {new Date(pendingPreview.expiresAt).toLocaleTimeString()}
            </p>

            {pendingPreview.requiresHighValueConfirm && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  {hvStep1Confirmed
                    ? 'Final confirmation required (Step 2 of 2 · over ₹2,000)'
                    : 'Additional confirmation required (Step 1 of 2 · over ₹2,000)'}
                </p>
                <label className="mt-2.5 flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-[#F26722]"
                  />
                  <span>
                    {hvStep1Confirmed ? (
                      <>
                        Final step: I re-confirm placing this simulated order for{' '}
                        <strong>₹{pendingPreview.totalAmount}</strong>.
                      </>
                    ) : (
                      <>
                        I acknowledge this simulated order totals{' '}
                        <strong>₹{pendingPreview.totalAmount}</strong> and want to proceed to final confirmation.
                      </>
                    )}
                  </span>
                </label>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-xl border border-[#D6D3CD] px-4 py-2.5 text-xs font-semibold text-[#334155] hover:bg-[#FFF9F2]"
              >
                Go back
              </button>
              <button
                onClick={() => void handlePlaceOrder()}
                disabled={placingOrder || (pendingPreview.requiresHighValueConfirm && !highValueAck)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F26722] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#D95514] disabled:opacity-50"
              >
                {placingOrder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {pendingPreview.requiresHighValueConfirm
                  ? hvStep1Confirmed
                    ? 'Confirm & place simulated order (Step 2 of 2)'
                    : 'Confirm high-value amount (Step 1 of 2)'
                  : 'Confirm & place simulated order'}
              </button>
            </div>
          </div>
        </div>
      )}
      {celebrationKey > 0 && (
        <OrderCelebration
          key={celebrationKey}
          onDone={() => setCelebrationKey(0)}
        />
      )}
    </div>
  );
};

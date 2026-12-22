import React from 'react';
import { X, Terminal, ShieldCheck, BookOpen } from 'lucide-react';

interface DeveloperDocsModalProps {
  open: boolean;
  onClose: () => void;
}

const MCP_TOOLS = [
  ['search_restaurants', 'Search kitchens and dishes by city, cuisine, diet, price, ETA, spice, and allergens'],
  ['get_menu', 'Retrieve sanitized menu with spice level, Jain tag, prep time, and safety checks'],
  ['add_to_cart', 'Add or update dishes in the authenticated user cart with guardrail checks'],
  ['view_cart', 'Inspect scoped cart items, subtotal, delivery fee, taxes, and ETA'],
  ['preview_order', 'Generate expiring hash-bound confirmation ID and flag orders over ₹2,000'],
  ['place_order', 'Submit verified order only with valid, unexpired confirmation ID'],
  ['track_order', 'Read live simulated order lifecycle status and history'],
  ['cancel_order', 'Cancel eligible active orders belonging to the authenticated user'],
];

export const DeveloperDocsModal: React.FC<DeveloperDocsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#17233B]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dev-docs-title"
      onClick={onClose}
    >
      <div
        className="animate-modal-in max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-[#EAE5DE] bg-white p-6 shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#EAE5DE] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFE7D5] text-[#F26722]">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 id="dev-docs-title" className="text-xl font-extrabold text-[#17233B]">
                Developer Documentation
              </h2>
              <p className="text-xs text-[#687386]">
                Reference for evaluators and MCP client integrations (see README.md &amp; ARCHITECTURE.md)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-[#687386] transition-colors hover:bg-[#FFF9F2] hover:text-[#17233B]"
            aria-label="Close developer documentation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-xs text-[#687386]">
          <div className="rounded-2xl border border-[#EAE5DE] bg-[#FFF9F2] p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-[#17233B]">
              <Terminal className="h-4 w-4 text-[#13866B]" />
              Endpoints (Streamable HTTP + Bearer Auth)
            </p>
            <div className="mt-2.5 space-y-1.5 font-mono text-[11px] text-[#17233B]">
              <p>POST {window.location.origin}/mcp</p>
              <p>POST {window.location.origin}/api/eval/token</p>
            </div>
            <p className="mt-2.5 leading-relaxed">
              Call <code className="font-mono text-[#17233B]">POST /api/eval/token</code> with{' '}
              <code className="font-mono">{`{ diet, allergens, city, budget }`}</code> to create an isolated user and Bearer token accepted by{' '}
              <code className="font-mono text-[#17233B]">/mcp</code>.
            </p>
          </div>

          <div>
            <p className="text-xs font-bold text-[#17233B]">Available MCP Tools (8)</p>
            <div className="mt-2 divide-y divide-[#F5EFE6] rounded-2xl border border-[#EAE5DE]">
              {MCP_TOOLS.map(([name, desc]) => (
                <div key={name} className="flex flex-col justify-between gap-1 px-4 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#17233B]">
                    {name}
                  </span>
                  <span className="text-[11px] text-[#687386] sm:text-right">{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-[#EAF7F3] p-3.5 text-[11px] text-[#13866B]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              All dietary restrictions, allergen exclusions, closed-restaurant blocks, expiring SHA-256 confirmation IDs, and ₹2,000+ double-confirmation gates are enforced deterministically on the server.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

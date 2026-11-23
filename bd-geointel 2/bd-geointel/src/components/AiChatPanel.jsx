import React, { useState } from 'react';
import { 
  Sparkles, Send, Bot, User, CheckCircle2, MapPin, RefreshCw
} from 'lucide-react';
import { DISTRICTS_DATA, SAMPLE_AI_QUERIES } from '../data/districtsData';
import { matchIntent } from '../lib/intentMatcher';

export default function AiChatPanel({
  onHighlightDistricts,
  onSelectDistrictByName,
  initialPrompt,
  onPromptConsumed
}) {
  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      sender: 'ai',
      text: `This prototype answers questions from its local ${DISTRICTS_DATA.length}-district sample. Ask about rivers, agriculture, tourism, demographics, or comparisons.`,
      referencedDistricts: [],
      sources: [],
      timestamp: "Just now"
    }
  ]);

  const handleSend = (textToSend) => {
    const query = textToSend || inputQuery;
    if (!query.trim() || isLoading) return;

    // Append user query
    const userMsg = {
      id: Date.now().toString(),
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setIsLoading(true);

    // Local intent matching prototype (AIR-01, AIR-02, AIR-03).
    setTimeout(() => {
      const result = matchIntent(query, DISTRICTS_DATA);

      const aiMsg = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: result.text,
        referencedDistricts: result.districtIds,
        sources: result.sources,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, aiMsg]);
      setIsLoading(false);

      // Trigger Map synchronization (FR-16)
      if (result.districtIds.length > 0) {
        onHighlightDistricts(result.districtIds);
      }
    }, 700);
  };

  const consumedPromptId = React.useRef(null);

  React.useEffect(() => {
    if (!initialPrompt || consumedPromptId.current === initialPrompt.id) return;

    consumedPromptId.current = initialPrompt.id;
    handleSend(initialPrompt.text);
    onPromptConsumed(initialPrompt.id);
  }, [initialPrompt, onPromptConsumed]);

  return (
    <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800 text-slate-100">
      {/* Header */}
      <div className="p-3.5 border-b border-slate-800 bg-slate-900/80 backdrop-blur flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center border border-indigo-500/30">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              Geo-Copilot Prototype
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-mono">
                Local data
              </span>
            </h2>
            <p className="text-[10px] text-slate-400">Keyword matching over bundled district records</p>
          </div>
        </div>

        <button
          onClick={() => {
            setMessages([
              {
                id: 'welcome',
                sender: 'ai',
                text: "Chat cleared. What district or indicator would you like to explore?",
                referencedDistricts: [],
                sources: ["BBS 2022"],
                timestamp: "Just now"
              }
            ]);
            onHighlightDistricts([]);
          }}
          className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition"
          title="Reset chat"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Suggested Query Chips */}
      <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-950/40 overflow-x-auto whitespace-nowrap flex gap-1.5 no-scrollbar">
        {SAMPLE_AI_QUERIES.slice(0, 4).map((q, i) => (
          <button
            key={i}
            onClick={() => handleSend(q)}
            className="text-[11px] px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition flex-shrink-0"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 p-3.5 space-y-4 overflow-y-auto">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-2xl p-3 text-xs leading-relaxed ${
                msg.sender === 'user'
                  ? 'bg-emerald-600 text-white rounded-br-none shadow-md'
                  : 'bg-slate-800/90 text-slate-200 border border-slate-700/80 rounded-bl-none shadow-lg'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1 opacity-75 text-[10px]">
                {msg.sender === 'user' ? (
                  <>
                    <User className="w-3 h-3" />
                    <span>You</span>
                  </>
                ) : (
                  <>
                    <Bot className="w-3 h-3 text-indigo-400" />
                    <span className="font-semibold text-indigo-300">GeoIntel Assistant</span>
                  </>
                )}
                <span className="ml-auto">{msg.timestamp}</span>
              </div>

              {/* Message text with basic markdown formatting */}
              <div className="whitespace-pre-line space-y-1">
                {msg.text.split('\n').map((line, idx) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>

              {/* Map Sync Badges */}
              {msg.referencedDistricts && msg.referencedDistricts.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-700/60 flex items-center flex-wrap gap-1.5">
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-indigo-400" />
                    Map Synced:
                  </span>
                  {msg.referencedDistricts.map((dId) => (
                    <button
                      key={dId}
                      onClick={() => onSelectDistrictByName(dId)}
                      className="px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 text-[10px] font-medium capitalize transition"
                    >
                      {dId} → Focus
                    </button>
                  ))}
                </div>
              )}

              {/* Citations & Sources (AIR-05) */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-2 pt-1.5 border-t border-slate-700/40 text-[9px] text-slate-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                  <span>
                    <strong>Dataset source labels (unverified):</strong> {msg.sources.join(', ')}
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-start gap-2 text-xs text-slate-400">
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
              <span>Synthesizing district knowledge & spatial bounds...</span>
            </div>
          </div>
        )}
      </div>

      {/* Input Form */}
      <div className="p-3 border-t border-slate-800 bg-slate-900/90 backdrop-blur">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="relative flex items-center"
        >
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask about included district records..."
            className="w-full bg-slate-800 border border-slate-700 focus:border-indigo-500 rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none transition shadow-inner"
          />
          <button
            type="submit"
            disabled={!inputQuery.trim() || isLoading}
            className="absolute right-2 p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600 text-white transition"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-1">
          <span>Local prototype; no external AI service</span>
          <span>AIR-04</span>
        </div>
      </div>
    </div>
  );
}

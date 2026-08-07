import React, { useState, useEffect, useRef } from "react";
import {
  callOpenAI,
  generateHighlight,
  generateDetailedSummary,
  generateMetadataFromReflection,
} from "../functions/openai.js";
import LottieAnimation from "../components/LottieAnimation.js";
import reflect from "../assets/animations/reflect.json";
import reflecting from "../assets/animations/reflect.json";
import { ReflectHeading } from "../components/ReflectHeading";
import { useNavigate } from "react-router-dom";
import { createReflection } from "../functions/api";
import ShareReflectionModal from "../components/ShareReflectionModal";
import { reflectSystemPrompt } from "../utils/openAiPrompt";
import { trackAction } from "../utils/umami";
import { useDictation } from "../hooks/useDictation";

const MicIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M6 11a6 6 0 0 0 12 0" />
    <line x1="12" y1="17" x2="12" y2="20.5" />
    <line x1="9" y1="20.5" x2="15" y2="20.5" />
  </svg>
);

const MicButton = ({ recording, transcribing, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={transcribing}
    aria-label={recording ? "Stop recording" : "Speak your reflection"}
    title={recording ? "Tap to stop" : "Speak your reflection"}
    className={`shrink-0 w-11 h-11 rounded-full flex items-center justify-center shadow-sm transition ${recording
      ? "bg-[#f3d9d4] text-[#b0564a] animate-pulse"
      : "bg-[#ece8e1] text-[#5e5a55] hover:bg-[#e4dfd6]"
      } ${transcribing ? "opacity-70 cursor-wait" : ""}`}
  >
    {transcribing ? (
      <span className="flex gap-0.5">
        {[0, 150, 300].map((d) => (
          <span
            key={d}
            className="w-1 h-1 rounded-full bg-current animate-pulse"
            style={{ animationDelay: `${d}ms` }}
          />
        ))}
      </span>
    ) : recording ? (
      <span className="w-3 h-3 rounded-[3px] bg-current" />
    ) : (
      <MicIcon />
    )}
  </button>
);

const ChipButton = ({ onClick, disabled = false, children }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className="px-3.5 py-1.5 text-xs rounded-full border border-[#e2d8c5] bg-[#faf7f0] text-[#6e6861] hover:bg-[#f2ede2] hover:text-[#3c3a37] shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
  >
    {children}
  </button>
);

const DictationStatus = ({ recording, transcribing, error }) => {
  if (error) return <p className="text-xs text-[#b06a5f] mt-1">{error}</p>;
  if (transcribing) return <p className="text-xs text-[#8c8371] italic mt-1">Listening back…</p>;
  if (recording) return <p className="text-xs text-[#8c8371] italic mt-1">Recording… tap ⏺ when you're done.</p>;
  return null;
};

const ReflectChatPage = () => {
  const navigate = useNavigate();
  const userId =
    localStorage.getItem("breatheUserId") || /* rare */ "unknown_user";

  const [messages, setMessages] = useState(() => {
    return (
      JSON.parse(localStorage.getItem("breatheChatHistory")) || [
        {
          role: "assistant",
          content: "What happened today?",
        },
      ]
    );
  });
  const [input, setInput] = useState("");
  const [hasTyped, setHasTyped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasStarted, setHasStarted] = useState(messages.length > 1);
  const [showShareModal, setShowShareModal] = useState(false);
  const [reflectionMetadata, setReflectionMetadata] = useState({
    reflection: "",
    alias: "",
    feeling: "",
    tags: [],
  });
  const [loadingMetadata, setLoadingMetadata] = useState(false);
  const [submittingReflection, setSubmittingReflection] = useState(false);
  const [bounceIndex, setBounceIndex] = useState(null);

  const endRef = useRef(null);

  const dictation = useDictation((text) => {
    trackAction("Reflect - Voice transcript added");
    setHasTyped(true);
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  });

  useEffect(() => {
    localStorage.setItem("breatheChatHistory", JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // useEffect(() => {
  //   const interval = setInterval(() => {
  //     const randomIndex = Math.floor(Math.random() * 2); // 0, 1, or 2
  //     setBounceIndex(randomIndex);

  //     setTimeout(() => setBounceIndex(null), 3000); // remove after animation
  //   }, 3000); // 6-9s random interval

  //   return () => clearInterval(interval);
  // }, []);

  const handleSend = async () => {
    trackAction("Reflect - Send to Chat")
    if (!input.trim()) return;
    const userMessage = input.trim();
    setInput("");
    setLoading(true);
    setHasStarted(true);

    const newMessages = [...messages, { role: "user", content: userMessage }];
    setMessages(newMessages);

    const systemPrompt = reflectSystemPrompt;

    const finalMessages = [systemPrompt, ...newMessages.slice(-4)];

    const aiText = await callOpenAI(finalMessages);
    if (aiText) trackAction("Reflect - AI Replied")
    const updatedMessages = [
      ...newMessages,
      { role: "assistant", content: aiText },
    ];
    setMessages(updatedMessages);
    setLoading(false);
  };

  const handleStartFresh = () => {
    trackAction("Reflect - Start Fresh")
    const freshStart = [
      {
        role: "assistant",
        content: "What happened today?",
      },
    ];
    setMessages(freshStart);
    setHasStarted(false);
    setInput("");
    localStorage.setItem("breatheChatHistory", JSON.stringify(freshStart));
  };

  const handleSaveReflection = async () => {
    trackAction("Reflect - Save Reflection")
    setSaving(true);
    const convoMessages = messages.filter((m) => m.role === "user");
    const highlight = await generateHighlight(convoMessages);
    const aiSummary = await generateDetailedSummary(convoMessages);

    if (highlight && aiSummary) trackAction("Reflect - AI Reflection Saved")

    const newSummary = {
      date: new Date().toISOString(),
      highlight,
      aiSummary,
    };

    const stored = JSON.parse(localStorage.getItem("breatheArchive")) || [];
    const updated = [newSummary, ...stored];
    localStorage.setItem("breatheArchive", JSON.stringify(updated));

    // Open the book to the page we just wrote (newest = last leaf).
    localStorage.setItem("breatheBookPage", String(updated.length - 1));

    setSaving(false);
    navigate("/storybook");
  };

  const handleShareWithPeers = async () => {
    trackAction("Reflect - Share with Peers")
    const convoMessages = messages.filter((m) => m.role === "user");
    setShowShareModal(true);
    setLoadingMetadata(true);
    const metadata = await generateMetadataFromReflection(convoMessages);
    trackAction("Reflect - Metadata generated")
    setReflectionMetadata(metadata);
    setLoadingMetadata(false);
    // setShowShareModal(true);
  };

  const handleShareSubmit = async () => {
    trackAction("Reflect - Submit Reflection clicked")
    setSubmittingReflection(true);
    try {
      const { reflection, alias, feeling, tags } = reflectionMetadata;
      const reflectionData = {
        userId,
        alias,
        feeling,
        reflection,
        tags,
      };

      await createReflection(reflectionData);
      trackAction("Reflect - Submit Reflection success")

      // alert("Your reflection has been shared with peers. 🌱");
      setSubmittingReflection(false);
      setShowShareModal(false);
      navigate("/connect?section=your-reflections"); // Navigate to Peer Room -- Your Reflections section
    } catch (error) {
      console.error("Error sharing reflection:", error);
      alert(`Failed to share reflection. Please try again.`);
    }
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    setInput(value);

    if (!hasTyped && value.trim() !== "") {
      trackAction("Reflect - User started typing");
      setHasTyped(true);
    }
  };

  return (
    <div className="flex flex-col max-w-2xl mx-auto px-2">
      {/* Heading — loud in the empty state, quiet once you're writing */}
      <div className="flex flex-col items-center mb-4">
        <ReflectHeading compact={hasStarted} showQuote={!hasStarted} />
      </div>

      {/* Conditional Content */}
      {hasStarted ? (
        <>
          {/* Chat Container — a quiet conversation on paper */}
          <LottieAnimation animation={reflecting} opacity={0.16} scale={1} zIndex={-1} />
          <div className="flex-1 flex flex-col rounded-2xl bg-[#fdfbf5] border border-[#e9e0cd] shadow-[0_12px_34px_-20px_rgba(60,50,35,0.35)] overflow-hidden">
            {/* Scrollable Messages */}
            <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5 max-h-[46vh] scrollbar-hide">
              {messages.map((msg, idx) =>
                msg.role === "user" ? (
                  <div
                    key={idx}
                    className="max-w-[78%] ml-auto rounded-2xl rounded-br-md bg-[#efe9dc] text-[#3c3a37] px-4 py-2.5 text-[0.95rem] leading-relaxed whitespace-pre-line shadow-sm"
                  >
                    {msg.content}
                  </div>
                ) : (
                  <div
                    key={idx}
                    className="max-w-[88%] mr-auto border-l-2 border-[#ddd0b3] pl-4 font-serif italic text-[1.05rem] leading-[1.75] text-[#4a463f]"
                  >
                    {msg.content
                      .split("\n")
                      .filter((line) => line.trim() !== "")
                      .map((line, i) => {
                        const isNewest = idx === messages.length - 1;
                        return (
                          <p
                            key={i}
                            className={`${i > 0 ? "mt-2" : ""} ${isNewest ? "animate-fade-in" : ""}`}
                            style={isNewest ? { animationDelay: `${i * 0.45}s`, animationFillMode: "both" } : undefined}
                          >
                            {line}
                          </p>
                        );
                      })}
                  </div>
                )
              )}
              {loading && (
                <div className="flex items-center gap-1.5 pl-1" aria-label="reflecting">
                  {[0, 200, 400].map((d) => (
                    <span
                      key={d}
                      className="w-1.5 h-1.5 rounded-full bg-[#c9bfa8] animate-pulse"
                      style={{ animationDelay: `${d}ms` }}
                    />
                  ))}
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Input Field */}
            <div className="flex flex-col border-t border-[#eee5d3] px-4 py-3 bg-[#f8f5ee]">
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="Keep sharing here, softly…"
                  value={input}
                  onChange={(e) => handleInputChange(e)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !loading) handleSend();
                  }}
                  className="flex-1 bg-white/70 border border-[#e4dcc9] px-4 py-2.5 rounded-full text-[0.95rem] focus:outline-none focus:ring-2 focus:ring-[#e0d6bf] transition"
                />
                {dictation.supported && (
                  <MicButton
                    recording={dictation.recording}
                    transcribing={dictation.transcribing}
                    onClick={dictation.toggle}
                  />
                )}
                <button
                  onClick={handleSend}
                  disabled={loading}
                  className="bg-[#3c3a37] text-[#f8f4ef] px-5 py-2.5 rounded-full text-sm font-medium hover:bg-[#2e2c2a] transition shadow-sm disabled:opacity-40"
                >
                  Reflect
                </button>
              </div>
              <DictationStatus
                recording={dictation.recording}
                transcribing={dictation.transcribing}
                error={dictation.error}
              />
            </div>
          </div>

          {/* Quiet actions, resting below the conversation */}
          <div className="flex justify-center flex-wrap gap-2 mt-4">
            <ChipButton onClick={handleSaveReflection} disabled={saving}>
              {saving ? "Binding the page…" : "📖 Add to my book"}
            </ChipButton>
            <ChipButton onClick={handleStartFresh}>🔄 Begin again</ChipButton>
            <ChipButton onClick={handleShareWithPeers} disabled={loadingMetadata}>
              {loadingMetadata ? "Preparing…" : "🤝 Offer to someone"}
            </ChipButton>
          </div>
        </>
      ) : (
        // Welcome Section
        <div className="flex-1 flex flex-col items-center justify-center space-y-7 py-10">
          <LottieAnimation animation={reflect} opacity={0.22} zIndex={-1} />
          <div className="text-center font-serif text-2xl sm:text-3xl text-[#3c3a37] max-w-md leading-snug">
            What happened today?
          </div>
          <div className="w-full max-w-md flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="Tell it what happened today…"
                value={input}
                onChange={(e) => handleInputChange(e)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !loading) handleSend();
                }}
                className="flex-1 bg-white/70 border border-[#e4dcc9] px-5 py-3 rounded-full text-base focus:outline-none focus:ring-2 focus:ring-[#e0d6bf] transition"
              />
              {dictation.supported && (
                <MicButton
                  recording={dictation.recording}
                  transcribing={dictation.transcribing}
                  onClick={dictation.toggle}
                />
              )}
              <button
                onClick={handleSend}
                disabled={loading}
                className="bg-[#3c3a37] text-[#f8f4ef] px-5 py-3 rounded-full text-base font-medium hover:bg-[#2e2c2a] transition shadow-sm disabled:opacity-40"
              >
                Reflect
              </button>
            </div>
            <DictationStatus
              recording={dictation.recording}
              transcribing={dictation.transcribing}
              error={dictation.error}
            />
          </div>
        </div>
      )}

      {/* Back to Storybook Button */}
      <div className="mt-6 flex justify-center">
        <button
          onClick={() => {
            trackAction("Reflect - Back to Book");
            navigate("/storybook");
          }}
          className="bg-[#f1ece4] hover:bg-[#e7e2db] text-[#3c3a37] font-medium px-6 py-2 rounded-md transition shadow-sm hover:shadow-md"
        >
          👈 Back to my book
        </button>
      </div>

      {/* Share Modal */}
      <ShareReflectionModal
        isOpen={showShareModal}
        onClose={() => {
          trackAction("Share with Peers - Cancel");
          setShowShareModal(false)
        }}
        onSubmit={handleShareSubmit}
        submitting={submittingReflection}
        reflectionMetadata={reflectionMetadata}
        setReflectionMetadata={setReflectionMetadata}
        loadingMetadata={loadingMetadata}
      />
    </div >
  );
};

export default ReflectChatPage;

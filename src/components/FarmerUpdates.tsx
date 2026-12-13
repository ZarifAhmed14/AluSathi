import { useEffect, useState } from "react";
import { Bell, MessagesSquare } from "lucide-react";
import { getSupabase, getAccessToken } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { localToday } from "@/lib/local-date";
import { seasonDay } from "@/lib/crop-advice";
import "./FarmerUpdates.css";

type Message =
  Database["public"]["Functions"]["agent03_farmer_messages"]["Returns"][number];
type Props = {
  userId?: string;
  view: string;
  bn: boolean;
  plantingDate: string;
  district: string;
};
const pageSize = 30;

function SeasonNotice({ userId, plantingDate, district, bn, view }: Props) {
  const key = [
    "fertilizer-date",
    userId || "guest",
    district,
    plantingDate,
  ].join(":");
  const [due, setDue] = useState(() => localStorage.getItem(key) || "");
  const [today, setToday] = useState(localToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(localToday()), 60000);
    return () => clearInterval(timer);
  }, []);
  const day = seasonDay(plantingDate);
  const days = (Date.parse(due) - Date.parse(today)) / 86400000;
  const number = (n: number) => n.toLocaleString(bn ? "bn-BD" : "en");
  return (
    <div>
      <a href={day ? "#season" : "#settings"}>
        <Bell size={18} />
        {day
          ? bn
            ? "মৌসুমের দিন " + number(day)
            : "Season day " + day
          : bn
            ? "রোপণের তারিখ দিন"
            : "Set planting date"}
        {day &&
          days >= 0 &&
          (bn
            ? days
              ? " · " + number(days) + " দিন পর আপনার সার দেওয়ার সময়"
              : " · আজ আপনার সার দেওয়ার সময়"
            : days
              ? " · Fertilizer due in " + days + (days === 1 ? " day" : " days")
              : " · Fertilizer due today")}
      </a>
      {view === "season" && day && (
        <label>
          {bn
            ? "সার দেওয়ার তারিখ (এই ডিভাইসে)"
            : "Fertilizer date (this device)"}
          <input
            type="date"
            min={today}
            value={due}
            onChange={(e) => {
              setDue(e.target.value);
              localStorage.setItem(key, e.target.value);
            }}
          />
        </label>
      )}
    </div>
  );
}

export default function FarmerUpdates(props: Props) {
  const { userId, bn, view } = props;
  const profile = view === "profile";
  const key = "inbox-read:" + userId;
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(key)));
  const [latest, setLatest] =
    useState<Pick<Message, "seq" | "direction" | "business">>();
  const [thread, setThread] = useState("");
  const [{ rows, more }, setFeed] = useState<{
    rows: Message[];
    more: boolean;
  }>({ rows: [], more: false });
  const threads = new Map(
    rows.map((m) => [
      m.thread,
      m.business +
        " · " +
        m.variety +
        " · " +
        m.district +
        " · " +
        m.thread.slice(0, 6),
    ]),
  );
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!userId) return;
    if (!profile) setThread("");
    let active = true,
      pending = false,
      loaded = 0;
    async function check() {
      if (pending || document.hidden || !getAccessToken()) return;
      pending = true;
      try {
        if (profile && loaded) {
          const head = await getSupabase()
            .rpc("agent03_farmer_messages", { p_limit: 1 })
            .select("seq")
            .abortSignal(AbortSignal.timeout(12000));
          if (!active) return;
          if (head.error) throw head.error;
          if (head.data[0]?.seq === loaded) {
            setError(false);
            return;
          }
        }
        const query = getSupabase().rpc("agent03_farmer_messages", {
          p_limit: profile ? pageSize : 1,
        });
        const result = await (
          profile ? query : query.select("seq,direction,business")
        ).abortSignal(AbortSignal.timeout(12000));
        if (!active) return;
        if (result.error) throw result.error;
        setError(false);
        const head = result.data[0] as Message | undefined;
        setLatest(
          head && {
            seq: head.seq,
            direction: head.direction,
            business: head.business,
          },
        );
        if (profile) {
          loaded = head?.seq || 0;
          const messages = result.data as Message[];
          setFeed((old) => {
            const overlap = messages.findIndex(
              (m) => m.seq === old.rows[0]?.seq,
            );
            if (overlap < 0)
              return { rows: messages, more: messages.length === pageSize };
            return {
              rows: [...messages.slice(0, overlap), ...old.rows],
              more: old.more,
            };
          });
          if (head && !document.hidden && (!thread || thread === head.thread)) {
            localStorage.setItem(key, String(head.seq));
            setSeen(head.seq);
          }
        }
      } catch {
        if (active) setError(true);
      } finally {
        pending = false;
      }
    }
    void check();
    const timer = setInterval(check, 20000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [userId, profile, key, thread]);

  async function older() {
    setLoading(true);
    try {
      const cursor = rows[rows.length - 1].seq;
      const { data, error } = await getSupabase().rpc("agent03_farmer_messages", {
        p_before: cursor,
        p_limit: pageSize,
      });
      if (error) throw error;
      setFeed((old) =>
        old.rows.at(-1)?.seq === cursor
          ? { rows: [...old.rows, ...data], more: data.length === pageSize }
          : old,
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  const fresh = latest && latest.seq > seen;
  return (
    <aside className="app-shell farmer-updates">
      <div className="update-strip">
        <SeasonNotice key={props.district + props.plantingDate} {...props} />
        {userId && (
          <a
            href="#profile-messages"
            onClick={() => setThread("")}
            aria-live="polite"
            className={fresh ? "unread" : ""}
          >
            <MessagesSquare size={19} />
            {fresh
              ? (latest.direction === "inbound"
                  ? bn
                    ? "নতুন উত্তর · "
                    : "Reply from "
                  : bn
                    ? "এজেন্ট বার্তা পাঠিয়েছে · "
                    : "Agent messaged ") + latest.business
              : bn
                ? "ক্রেতার বার্তা"
                : "Buyer messages"}
          </a>
        )}
      </div>
      {profile && userId && (
        <section id="profile-messages">
          <h2>{bn ? "ক্রেতার সঙ্গে কথোপকথন" : "Buyer conversations"}</h2>
          {error ? (
            <p role="alert">
              {bn
                ? "বার্তা লোড হয়নি। আবার চেষ্টা চলছে।"
                : "Could not load messages. Retrying."}
            </p>
          ) : (
            !rows.length && (
              <p>{bn ? "এখনো কোনো বার্তা নেই।" : "No messages yet."}</p>
            )
          )}
          {rows.length > 0 && (
            <div className="message-feed" tabIndex={0}>
              {threads.size > 1 && (
                <select
                  aria-label={bn ? "কথোপকথন" : "Conversation"}
                  value={thread}
                  onChange={(e) => setThread(e.target.value)}
                  style={{ maxWidth: "100%" }}
                >
                  <option value="">{bn ? "সব বার্তা" : "All messages"}</option>
                  {Array.from(threads, ([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              {rows
                .filter((m) => !threads.has(thread) || m.thread === thread)
                .map((m) => (
                  <article key={m.seq} className={m.direction}>
                    <strong>
                      {m.direction === "outbound" ? "Agent 03 → " : ""}
                      {m.business}
                    </strong>
                    <small>
                      {m.variety} · {m.district} ·{" "}
                      {new Date(m.received_at).toLocaleString(
                        bn ? "bn-BD" : "en-GB",
                      )}
                    </small>
                    <p dir="auto">{m.body}</p>
                  </article>
                ))}
              {more && (
                <button disabled={loading} onClick={older}>
                  {bn ? "আগের বার্তা" : "Older messages"}
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </aside>
  );
}

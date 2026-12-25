import { useCallback, useEffect, useState } from "react";
import { useProfile } from "../app/ProfileContext";
import { buildSkillMap } from "../lib/skillMap.js";
import supabase from "../lib/supabase";

const NO_GAPS = [];

/** The student's topics and how well each one is known. `skills` is null until loaded. */
export function useSkillMap() {
  const { profile, refreshProfile } = useProfile();
  const userId = profile?.user_id;
  const ownGaps = Array.isArray(profile?.knowledge_gaps) ? profile.knowledge_gaps : NO_GAPS;
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    const [attempts, schedules, added, gaps] = await Promise.all([
      supabase.from("session_quiz_attempts").select("quiz_id, answers, created_at, session_quizzes(title, Study(Subject, Topic))").eq("user_id", userId).order("created_at", { ascending: false }).limit(300),
      supabase.from("flashcard_schedules").select("flashcard_id, repetitions, lapses, session_flashcards(Study(Subject, Topic))").eq("user_id", userId).limit(1000),
      supabase.from("learning_events").select("item_id, subject, topic").eq("user_id", userId).in("event", ["quiz_added", "card_added"]).not("topic", "is", null).order("created_at", { ascending: false }).limit(1000),
      supabase.from("knowledge_gaps").select("id, concept, evidence, status").eq("student_id", userId).order("created_at", { ascending: false }).limit(200),
    ]);
    const error = attempts.error || schedules.error || added.error || gaps.error;
    if (error) {
      console.error("Unable to load the skill map:", error);
      setFailed(true);
      return;
    }
    setRows({ attempts: attempts.data || [], schedules: schedules.data || [], added: added.data || [], gaps: gaps.data || [] });
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Clears the weak spots noted for a topic. Quiz and card results stay as they are. */
  const clearGaps = async (skill) => {
    const ids = skill.gaps.map((gap) => gap.id).filter(Boolean);
    if (ids.length) {
      const { error } = await supabase.from("knowledge_gaps").update({ status: "resolved", updated_at: new Date().toISOString() }).in("id", ids).eq("student_id", userId);
      if (error) throw error;
    }
    if (skill.own) {
      const kept = ownGaps.filter((concept) => String(concept).trim().replace(/\s+/g, " ").toLowerCase() !== skill.key);
      const { error } = await supabase.from("profiles").update({ knowledge_gaps: kept }).eq("user_id", userId);
      if (error) throw error;
      await refreshProfile();
    }
    await load();
  };

  return { skills: rows ? buildSkillMap({ ...rows, ownGaps }) : null, failed, reload: load, clearGaps };
}

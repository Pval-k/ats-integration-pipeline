// when an interview has no people assigned
const UNASSIGNED = "Unassigned";

export function buildCandidateOutput(candidate, upcomingRaw) {
  return {
    candidate_name: formatCandidateName(candidate),
    candidate_email: pickPrimaryEmail(candidate),
    current_role: formatCurrentRole(candidate),
    current_stage: resolveCurrentStage(candidate),
    upcoming_interviews: upcomingRaw.map(mapScheduledInterview),
  };
}

//empty string if no name
function formatCandidateName(candidate) {
  const parts = [candidate.first_name, candidate.last_name].filter((p) =>
    String(p || "").trim(),
  );
  return parts.length ? parts.map((p) => String(p).trim()).join(" ") : "";
}

//pick the first email from the email_addresses array otherwise null
function pickPrimaryEmail(candidate) {
  const v = candidate.email_addresses?.[0]?.value;
  return v && String(v).trim() ? String(v).trim() : null;
}

//format the current role as "Title at Company" if both exist otherwise return the title or company
function formatCurrentRole(candidate) {
  const title = candidate.title?.trim() || "";
  const company = candidate.company?.trim() || "";
  if (title && company) return `${title} at ${company}`;
  if (title) return title;
  if (company) return company;
  return null;
}

//only active applications are considered
//return the current stage of the application with the newest last_activity_at
function resolveCurrentStage(candidate) {
  const apps = candidate.applications;
  if (!Array.isArray(apps) || apps.length === 0) return null;

  const activeApps = apps.filter((a) => a.status === "active");
  if (activeApps.length === 0) return null;

  const sortedByRecentActivity = [...activeApps].sort((a, b) => {
    const bTime = Date.parse(String(b.last_activity_at || 0));
    const aTime = Date.parse(String(a.last_activity_at || 0));
    return bTime - aTime;
  });

  const winner = sortedByRecentActivity[0];
  const stageName = winner?.current_stage?.name?.trim();
  return stageName || null;
}

//convert the interview to the output shape
function mapScheduledInterview(row) {
  const { date, time } = formatInterviewDateAndTime(row.start);
  return {
    date,
    time,
    interviewer: formatInterviewers(row.interviewers),
    type: row.interview?.name?.trim() || "Unknown",
  };
}

//join the interviewer names with commas otherwise return "Unassigned"
function formatInterviewers(interviewers) {
  if (!Array.isArray(interviewers) || interviewers.length === 0)
    return UNASSIGNED;
  const names = interviewers.map((i) => i?.name?.trim()).filter(Boolean);
  return names.length ? names.join(", ") : UNASSIGNED;
}

//returns empty string for date and null for time if no start is provided
function formatInterviewDateAndTime(start) {
  if (!start) return { date: "", time: null };

  if (start.date_time) {
    const d = new Date(start.date_time);
    if (Number.isNaN(d.getTime())) return { date: "", time: null };
    return {
      date: d.toISOString().slice(0, 10),
      time: d.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "UTC",
      }),
    };
  }

  if (start.date) return { date: String(start.date).slice(0, 10), time: null };
  return { date: "", time: null };
}

//upcoming means either a specific time in the future or a date in the future, else false
export function isUpcomingInterview(row, now = new Date()) {
  const start = row?.start;
  if (!start) return false;

  if (start.date_time) {
    const t = Date.parse(start.date_time);
    return Number.isFinite(t) && t > now.getTime();
  }

  if (start.date) {
    const day = String(start.date).slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    return day >= today;
  }

  return false;
}

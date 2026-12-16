import { Link } from "@tanstack/react-router";
import { PublicPage } from "./resume-app";

const CONTACT_EMAIL = "viswatejatummala@gmail.com";
const UPDATED = "11 December 2026";

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "Who runs Shortlist",
    body: (
      <p>
        Shortlist (shortlist.viswa15.tech) is built and run by an independent developer, not a company. Questions about
        this policy or your data go to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    ),
  },
  {
    title: "What we collect",
    body: (
      <ul>
        <li><strong>Account details:</strong> your name and email address, and a hashed password if you set one. If you sign in with Google, we receive your Google account ID, name and email address, and nothing else from your Google account.</li>
        <li><strong>Sign-in codes:</strong> one-time email codes, stored only as a hash and valid for 10 minutes.</li>
        <li><strong>Resumes:</strong> the files you upload, the text extracted from them, and the ratings, feedback and search embeddings generated from that text.</li>
        <li><strong>Usage counts:</strong> when you use an AI feature, which one, whether it worked, how long it took and, if it failed, the technical reason (kept for 30 days), so the daily AI allowance can be enforced and problems spotted.</li>
        <li><strong>Feedback:</strong> star ratings and comments you send, with the page you sent them from. About an hour after you sign up, we email you once to ask for feedback, unless you have already given some; the email has a link to stop it, and we never send it twice.</li>
        <li><strong>What you create in the app:</strong> job descriptions you paste, match scores, tailored resumes, cover letters, chat messages, tracked applications, saved job searches and alert settings.</li>
      </ul>
    ),
  },
  {
    title: "How we use it",
    body: (
      <p>
        Only to run the features you use: signing you in, analysing and comparing your resumes, finding jobs, and sending
        the emails you asked for (sign-in codes and job alerts). We do not sell your data, show ads, or use it for anything
        else.
      </p>
    ),
  },
  {
    title: "Services that process your data",
    body: (
      <ul>
        <li><strong>Google Gemini API</strong> reads resume text and the content you submit to produce analyses, chat replies and embeddings. Shortlist uses Gemini's free tier, under which Google may use submitted content to improve its products. Do not upload anything you would not share on that basis.</li>
        <li><strong>Neon</strong> hosts the database (AWS, United States).</li>
        <li><strong>Render</strong> hosts the API server and <strong>Vercel</strong> hosts the website (United States).</li>
        <li><strong>Resend</strong> delivers sign-in codes, job alert emails and the one feedback request email.</li>
        <li><strong>ElevenLabs</strong> receives your voice recording when you ask a question by voice, to turn it into text, and the text of an answer when you choose to hear it read aloud. Shortlist does not store the recordings. If you use the voice navigator, the conversation (your voice, its replies, your first name, the page you started on, and the resume names, ratings and application statuses it looks up for you) is processed by ElevenLabs, which keeps a transcript and recording of each navigator conversation under its own retention policy.</li>
        <li><strong>Adzuna</strong> receives job search terms (role and location, not your resume) to return job listings.</li>
        <li><strong>Google Sign-In</strong>, if you choose it, confirms your identity.</li>
        <li><strong>Sentry</strong> receives error reports when something breaks: the error, the page or request, your browser type and your account ID. Not your email, resume or IP address.</li>
        <li><strong>Vercel Web Analytics</strong> counts page views (page, referrer, country, browser and device type) without cookies and without identifying you.</li>
        <li><strong>Better Stack</strong> stores server logs (requests, timings and errors) for a few days so problems can be fixed. Logs do not contain your resume text.</li>
      </ul>
    ),
  },
  {
    title: "Where your data is stored",
    body: <p>Your data is stored and processed in the United States, by the services above.</p>,
  },
  {
    title: "Your browser",
    body: (
      <p>
        Shortlist stores your sign-in token and a few display preferences in your browser's local storage. There are no
        advertising or tracking cookies.
      </p>
    ),
  },
  {
    title: "Keeping and deleting your data",
    body: (
      <p>
        We keep your data while your account exists. You can delete resumes, applications and saved searches in the app at
        any time. In <Link to="/settings">Settings</Link> you can download a copy of all your data as a JSON file, and
        delete your whole account and everything in it, immediately. If you can't sign in, email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from the address on the account and it will be done within
        30 days.
      </p>
    ),
  },
  {
    title: "Security",
    body: (
      <p>
        Passwords and sign-in codes are stored as hashes, connections are encrypted, and each account can only see its own
        data. No system is perfectly secure; if we learn of a breach affecting your data, we will email you.
      </p>
    ),
  },
  {
    title: "Children",
    body: <p>Shortlist is not meant for anyone under 16.</p>,
  },
  {
    title: "Changes",
    body: <p>If this policy changes, the "last updated" date at the top changes too. Significant changes will be announced in the app.</p>,
  },
];

export function PrivacyPage() {
  return (
    <PublicPage>
      <p className="text-xs uppercase tracking-[0.2em] text-brass">Privacy</p>
      <h1 className="mt-3 font-display text-4xl">Privacy policy</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last updated {UPDATED}</p>
      <div className="mt-10 space-y-10 text-sm leading-relaxed text-muted-foreground [&_a]:text-brass [&_a:hover]:text-brass-lt [&_li]:mt-2 [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-xl text-foreground">{section.title}</h2>
            <div className="mt-3 max-w-prose">{section.body}</div>
          </section>
        ))}
      </div>
      <p className="mt-12 text-sm"><Link to="/" className="text-brass hover:text-brass-lt">Back to Shortlist</Link></p>
    </PublicPage>
  );
}

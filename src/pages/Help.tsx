import { useMemo, useState } from 'react'
import { Search, LifeBuoy } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

// In-app guidance (user request, 2026-12-28): the settled system rules
// written for teachers and admin, plus troubleshooting for common issues.
// Content mirrors the decisions already live in the system — combined
// Total pass, Submit = approval, section-scoped Class 8 subjects,
// section-wise merit. Update this page whenever a rule changes.

type Section = {
  id: string
  title: string
  audience: 'all' | 'admin'
  body: string[]
}

const SECTIONS: Section[] = [
  {
    id: 'marks-entry',
    title: 'নম্বর এন্ট্রি (Marks Entry) — শিক্ষকদের জন্য',
    audience: 'all',
    body: [
      'নিজের অ্যাকাউন্টে লগইন করে Marks Entry খুলুন; সঠিক পরীক্ষা, শ্রেণি ও শাখা (Section) বেছে নিন।',
      'নম্বর লিখলেই অটো-সেভ হয় (লেখা থামার প্রায় ১ সেকেন্ড পর)। আলাদা করে Save চাপার দরকার নেই; উপরে "All changes saved" দেখলে বুঝবেন সেভ হয়ে গেছে।',
      'অনুপস্থিত শিক্ষার্থীর ঘরে AB লিখুন। ঘর খালি রাখবেন না — খালি ঘর মানে নম্বর এখনো দেওয়া হয়নি।',
      'এক্সেল থেকে কপি-পেস্ট করা যায়: এক কলাম = এক বিষয়, এক সারি = এক শিক্ষার্থী। পেস্টে AB থাকলে অনুপস্থিত হিসেবে বসবে।',
      'ভুল ঘর (পূর্ণমানের বেশি নম্বর) লাল দেখাবে এবং সেভ হবে না — ঠিক করে আবার লিখুন।',
      'নিজের বিষয়/শাখা না দেখালে স্ক্রিনশটসহ অ্যাডমিনকে জানান। নিজে থেকে অন্য কারও অ্যাকাউন্ট ব্যবহার করবেন না।',
    ],
  },
  {
    id: 'submit',
    title: 'Submit মানেই চূড়ান্ত অনুমোদন',
    audience: 'all',
    body: [
      'Submit চাপলেই নম্বর Approved হয়ে যায় — আলাদা যাচাই ধাপ নেই। Submit করার আগে পুরো কলাম মিলিয়ে নিন।',
      'Submit-এর পর নম্বর লক হয়ে যায়, শিক্ষক আর বদলাতে পারবেন না। ভুল Submit হলে অ্যাডমিনকে জানান — অ্যাডমিন ঠিক করতে পারবেন, ঠিক করা নম্বর Approved-ই থাকবে।',
      'কোনো ঘর খালি থাকলে বা ভুল থাকলে Submit হবে না; কোন শিক্ষার্থী/বিষয়ে সমস্যা তা মেসেজে দেখাবে।',
    ],
  },
  {
    id: 'pass-rule',
    title: 'পাসের নিয়ম — একটি সম্মিলিত (Combined) পাস নম্বর',
    audience: 'all',
    body: [
      'প্রতি বিষয়ে একটি মাত্র মোট (Total) পাস নম্বর আছে। রচনা, নৈর্ব্যক্তিক, ব্যবহারিক — আলাদা আলাদা পাস নম্বর নেই।',
      'কোনো অংশ খালি থাকলে সেই অংশ ০ ধরা হয়; শুধু খালি থাকার কারণে বিষয়ে ফেল হয় না — মোট নম্বর পাস নম্বরের সমান বা বেশি হলেই পাস।',
      'তবে আবশ্যিক বিষয়ে অনুপস্থিত (AB) থাকলে সেই বিষয়ে ফেল এবং GPA ০ হবে।',
      'দুই পত্রের বিষয়ে (বাংলা, ইংরেজি) দুই পত্রের নম্বর যোগ করে মোট পাস নম্বরের সঙ্গে মেলানো হয়।',
    ],
  },
  {
    id: 'section-subjects',
    title: 'অষ্টম শ্রেণির শাখা-ভিত্তিক বিষয়',
    audience: 'all',
    body: [
      'শাখা ক (Section A, ছাত্র): কৃষি শিক্ষা। শাখা খ (Section B, ছাত্রী): গার্হস্থ্য বিজ্ঞান। দুটোই ৫০ নম্বরের আবশ্যিক বিষয়।',
      'নিজের শাখার বিষয়টাই শুধু নম্বর এন্ট্রি ও রিপোর্ট কার্ডে আসবে। অন্য শাখার বিষয়ের নম্বর থাকলেও তা ফলাফলে ধরা হয় না, কার্ডেও ছাপা হয় না।',
    ],
  },
  {
    id: 'merit',
    title: 'মেধাক্রম (Merit Position)',
    audience: 'all',
    body: [
      'মেধাক্রম শাখা-ভিত্তিক: শাখা ক ও শাখা খ — দুটোতেই আলাদা মেধাক্রম ১ আছে।',
      'পাস করা শিক্ষার্থীরা আগে মোট নম্বরের ক্রমে, তারপর ফেল করা শিক্ষার্থীরা তাদের প্রাপ্ত নম্বরের ক্রমে — ফেল করা কেউ পাস করা কারো আগে আসবে না। ফেল করলেও মেধাক্রম পাওয়া যায়।',
      'সমান মোট নম্বর হলে একই মেধাক্রম।',
    ],
  },
  {
    id: 'report-cards',
    title: 'রিপোর্ট কার্ড ছাপা ও PDF',
    audience: 'all',
    body: [
      'Report Cards পেজে শ্রেণি ও শাখা বেছে শিক্ষার্থী খুঁজুন (নাম, রোল বা আইডি লিখে খোঁজা যায়)।',
      'Load all → Print all: কার্ড মেধাক্রমের ক্রমে ছাপা হয় — মেধাক্রম ১ সবার আগে।',
      'Download PDFs (ZIP): প্রতি শিক্ষার্থীর আলাদা PDF, নামে নাম-রোল-শাখা-পরীক্ষা থাকে। PDF ছাপা কার্ডের হুবহু একই।',
      'ছাপার সময় ব্রাউজারের "Headers and footers" অপশন বন্ধ রাখলে কার্ড এক পৃষ্ঠায় সুন্দরভাবে বসে।',
      'ফলাফল প্রকাশের তারিখ হাতে লেখার জন্য খালি থাকে।',
    ],
  },
  {
    id: 'trouble-blank',
    title: 'সমস্যা: পেজ সাদা / খালি দেখাচ্ছে',
    audience: 'all',
    body: [
      'প্রথমে হার্ড রিফ্রেশ করুন: Ctrl + Shift + R। আপডেটের পর পুরনো ক্যাশ থেকে এমন হতে পারে; সিস্টেম নিজে থেকেও কয়েক সেকেন্ডে ঠিক হয়ে যাওয়ার কথা।',
      'তবু না হলে ব্রাউজার বন্ধ করে আবার খুলুন, অথবা অন্য ব্রাউজারে চেষ্টা করুন। কোন পেজে সমস্যা তা অ্যাডমিনকে জানান।',
    ],
  },
  {
    id: 'trouble-login',
    title: 'সমস্যা: লগইন হচ্ছে না',
    audience: 'all',
    body: [
      'ইমেইল ও পাসওয়ার্ড ঠিকমতো লিখেছেন কিনা দেখুন (বড়-ছোট হাতের অক্ষর খেয়াল করুন)।',
      'পাসওয়ার্ড ভুলে গেলে অ্যাডমিনকে জানান — অ্যাডমিন নতুন পাসওয়ার্ড সেট করে দিতে পারবেন (কমপক্ষে ৮ অক্ষর)।',
      'নিজে নিজে অ্যাকাউন্ট খোলা যায় না; অ্যাকাউন্ট অ্যাডমিন তৈরি করে দেন।',
    ],
  },
  {
    id: 'admin-publish',
    title: 'অ্যাডমিন: ফলাফল প্রকাশ (Publish)',
    audience: 'admin',
    body: [
      'ফলাফল প্রকাশ শুধু Result Processing → Calculate & Publish দিয়ে হয়। এতে মোট, GPA, গ্রেড ও মেধাক্রম নতুন করে হিসাব হয়।',
      'কোনো আবশ্যিক বিষয়ের নম্বর বাকি থাকলে Publish থেমে যাবে এবং কোন শিক্ষার্থী/বিষয়ে বাকি তা নাম ধরে দেখাবে — নম্বর বসিয়ে বা AB দিয়ে আবার Publish করুন। আংশিক ফলাফল কখনো সেভ হয় না।',
      'প্রকাশিত ফলাফলে নম্বর বদলাতে হলে আগে Unlock করুন, নম্বর ঠিক করুন, তারপর আবার Calculate & Publish।',
      'Exam Subjects-এ পাস নম্বর বদলালে আগের প্রকাশিত ফলাফল বদলায় না — Unlock করে আবার Publish করতে হয়।',
    ],
  },
  {
    id: 'admin-exam-subjects',
    title: 'অ্যাডমিন: Exam Subjects (পূর্ণমান ও পাস নম্বর)',
    audience: 'admin',
    body: [
      'প্রতি অংশের পূর্ণমান ও পাস নম্বর বসানো যায়; Total pass নিজে থেকে যোগফল হয়, চাইলে হাতে লেখা যায়।',
      'বর্তমান নিয়মে অংশের পাস নম্বর ০ রেখে Total pass শেষে লিখুন — তাহলে শুধু মোট নম্বরেই পাস-ফেল হবে।',
      '"Separate pass" টিক দিলে প্রতিটি অংশে আলাদাভাবে পাস করতে হবে (ভবিষ্যতের জন্য তৈরি রাখা আছে; এখন বন্ধ)। টিক দেওয়ার আগে অংশের পাস নম্বরগুলো যাচাই করে নিন।',
      '৫০ নম্বরের বিষয়ে (ICT, গার্হস্থ্য বিজ্ঞান, কৃষি শিক্ষা) Total pass ১৭; ১০০ নম্বরের বিষয়ে ৩৩।',
    ],
  },
  {
    id: 'admin-backup',
    title: 'অ্যাডমিন: ব্যাকআপ',
    audience: 'admin',
    body: [
      'Settings → Backup → Download backup (.zip): পুরো ডাটাবেসের ব্যাকআপ নামবে। বড় কোনো পরিবর্তনের আগে এবং প্রতি পরীক্ষার ফলাফল প্রকাশের পর ব্যাকআপ নিন।',
      'ব্যাকআপ ফাইলে শিক্ষার্থীদের তথ্য থাকে — নিজের কাছে নিরাপদে রাখুন, GitHub বা প্রকাশ্যে কোথাও আপলোড করবেন না।',
      'Settings থেকে সোর্স কোডও ডাউনলোড করা যায়।',
    ],
  },
  {
    id: 'admin-new-year',
    title: 'অ্যাডমিন: নতুন শিক্ষাবর্ষ শুরু',
    audience: 'admin',
    body: [
      'ক্রম: (১) আগের বছরের ব্যাকআপ নিন, ফলাফল Locked রাখুন। (২) স্কুলের সিদ্ধান্ত নিন — প্রমোশন/রিপিট, নতুন ষষ্ঠ শ্রেণি ভর্তি, শাখা ও রোল। (৩) তারপর Academic Years-এ নতুন বছর তৈরি করে ভর্তি (Enrolment) বসান। সিদ্ধান্তের আগে ভর্তি তৈরি করবেন না।',
      'নতুন পরীক্ষার আগে Exam Subjects-এর পূর্ণমান/Total pass যাচাই করুন এবং শিক্ষকদের বিষয়-শাখা বণ্টন (Teacher Assignments) ঠিক করুন — অষ্টম শ্রেণি শাখা ক-এর কৃষি শিক্ষাসহ।',
      'আগের বছরের প্রকাশিত ফলাফল Locked আছে কিনা যাচাই করুন — নতুন বছরের কাজে পুরোনো ফলাফল ছোঁবেন না।',
      'ভর্তি তৈরির আগে প্রিভিউ মিলিয়ে দেখুন, তারপর প্রয়োগ করুন। পুরো শ্রেণি একসঙ্গে তুলতে Promote to Next Year পেজ ব্যবহার করুন — পাস/ফেল দেখে প্রতি শিক্ষার্থীর Promote/Repeat/Skip বেছে একবারে নতুন ভর্তি তৈরি হয়, পুরোনো ভর্তি ও ফলাফল অপরিবর্তিত থাকে।',
      'নবম–দশম শ্রেণির প্রকৃত বিষয় তালিকা স্কুল থেকে নিশ্চিত করুন (বর্তমান Science তালিকা নমুনা মাত্র) — নিশ্চিত না হয়ে ওই শ্রেণির আসল ফলাফল প্রকাশ করবেন না।',
      'প্রথম পরীক্ষার আগে একজন শিক্ষার্থীর নম্বর দিয়ে পুরো ধাপ (এন্ট্রি → Submit → Publish → কার্ড) একবার পরীক্ষা করে নিন; একটি রিপোর্ট কার্ড প্রিন্ট ও একটি ZIP PDF মিলিয়ে দেখুন (মেধাক্রম শাখা অনুযায়ী, Print all মেধাক্রমের ক্রমে)।',
      'শিক্ষকদের এই নির্দেশিকার শিক্ষক-অংশটি বুঝিয়ে দিন।',
      'পুরোনো/বাতিল স্ক্রিপ্ট বা মাইগ্রেশন আবার চালাবেন না। যেকোনো কাঠামোগত পরিবর্তনের আগে ব্যাকআপ নিন এবং কী যোগ হবে / কিছু মুছবে কিনা আগে স্পষ্ট করে নিন।',
    ],
  },
  {
    id: 'admin-students',
    title: 'অ্যাডমিন: শিক্ষার্থী, ভর্তি ও রোল',
    audience: 'admin',
    body: [
      'Students পেজে শিক্ষার্থী যোগ/সম্পাদনা এবং Enrolment ট্যাবে বছর-শ্রেণি-শাখা-রোল বদলানো যায়। রোল দ্বন্দ্ব হলে কার রোল তা দেখাবে।',
      'ভর্তি বদলালে নম্বর ও ফলাফল ভর্তির সঙ্গেই থাকে — হারায় না।',
      'এক্সেল দিয়ে শিক্ষার্থী ও নম্বর আমদানি করা যায় (Excel Import / Export)। নম্বর আমদানির ফাইলে প্রতি শাখার জন্য আলাদা ফাইল ব্যবহার করুন।',
    ],
  },
]

export default function Help() {
  const { role } = useAuth()
  const [query, setQuery] = useState('')
  const visible = useMemo(() => {
    const mine = SECTIONS.filter((s) => s.audience === 'all' || role === 'admin' || role === 'head_teacher')
    const q = query.trim().toLowerCase()
    if (!q) return mine
    return mine.filter((s) => s.title.toLowerCase().includes(q) || s.body.some((b) => b.toLowerCase().includes(q)))
  }, [query, role])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-700">
          <LifeBuoy className="h-6 w-6 text-emerald-600" /> সাহায্য ও নির্দেশিকা (Help &amp; Guidance)
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          সিস্টেমের নিয়ম ও সাধারণ সমস্যার সমাধান — শিক্ষক ও অ্যাডমিনের জন্য।
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="খুঁজুন… (যেমন: AB, Submit, মেধাক্রম, ব্যাকআপ)"
          className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
        />
      </div>

      {visible.length === 0 && (
        <p className="text-sm text-gray-500">কিছু পাওয়া যায়নি — অন্য শব্দে খুঁজে দেখুন, অথবা অ্যাডমিনকে জিজ্ঞেস করুন।</p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map((s) => (
          <section key={s.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-navy-700">{s.title}</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-gray-700">
              {s.body.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

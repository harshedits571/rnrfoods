"use client"

import { motion } from 'framer-motion';

const reasons = [
  {
    num: '01',
    title: 'Carefully Selected Ingredients',
    desc: 'We focus on selecting quality ingredients to bring the best flavour to your kitchen.',
  },
  {
    num: '02',
    title: 'Rich Aroma & Flavour',
    desc: 'Enjoy the natural aroma and delicious flavour of spices in every meal.',
  },
  {
    num: '03',
    title: 'Authentic Indian Taste',
    desc: 'Bringing traditional Indian flavours closer to your home.',
  },
  {
    num: '04',
    title: 'Quality Packaging',
    desc: 'Carefully packed to help maintain freshness, aroma and quality.',
  },
  {
    num: '05',
    title: 'Made for Every Kitchen',
    desc: 'From everyday cooking to special occasions, we add flavour to every recipe.',
  },
  {
    num: '06',
    title: 'Customer Satisfaction',
    desc: 'Your trust and satisfaction are at the heart of everything we do.',
  },
];

export default function Timeline() {
  return (
    <div className="relative mt-6 select-none">
      <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-[#cacacb]" />

      <div className="space-y-6">
        {reasons.map((r, idx) => (
          <motion.div
            key={r.num}
            className="relative pl-8"
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.08, duration: 0.35 }}
          >
            {/* Ring Dot */}
            <div className="absolute left-0 top-[3px] w-4 h-4 rounded-full bg-white border-2 border-[#111111] flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-[#111111]" />
            </div>

            <span className="font-display text-xl text-[#111111] leading-none block mb-1">
              {r.num}
            </span>
            <h4 className="font-sans font-semibold text-sm text-[#111111] mb-1">
              {r.title}
            </h4>
            <p className="text-xs text-[#707072] leading-relaxed max-w-md">
              {r.desc}
            </p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

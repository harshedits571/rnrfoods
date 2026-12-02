"use client"

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ProductSpecsData } from '@/lib/firebase/storefront';

const DEFAULT_SPECS: Required<ProductSpecsData> = {
  details_summary:
    '100% natural spices without added preservatives, starch fillers, MSG, artificial flavors, or synthetic colors.',
  form: 'Fresh Ground Powder',
  storage: 'Cool, Dry Airtight',
  shelf_life: '12 Months Batch',
  certification: 'FSSAI Approved',
  origin_text:
    'Sourced directly from certified spice-growing agricultural regions across Maharashtra, Karnataka, and Kerala. Ground in small batches using low-heat stone mills to ensure that the delicate essential oils do not evaporate during the grinding cycle.',
  manufactured_by:
    'Manufactured & Marketed by: RNR Foods / RNRFoods.',
  sensory_text:
    'Delivers robust aromatic warmth, clean culinary depth, and natural golden/ruby pigmentation that blooms immediately upon heating with oil or ghee.',
  sensory_tags: ['Pungent & Warm', 'High Volatile Oil', 'Rich Color Bloom'],
  shipping_text:
    'Orders placed through the website or WhatsApp are confirmed quickly and dispatched within 24 hours. We offer fast courier delivery pan-India.',
  guarantee_text:
    'Freshness Guarantee: If you receive a damaged pouch or seal defect, contact our support for an immediate free replacement.',
};

export default function ProductSpecs({ product }: { product: any }) {
  const [openSections, setOpenSections] = useState<{ [key: string]: boolean }>({
    details: true,
    origin: false,
    sensory: false,
    shipping: false,
  });

  const s: Required<ProductSpecsData> = {
    details_summary: product?.specs?.details_summary || DEFAULT_SPECS.details_summary,
    form: product?.specs?.form || DEFAULT_SPECS.form,
    storage: product?.specs?.storage || DEFAULT_SPECS.storage,
    shelf_life: product?.specs?.shelf_life || DEFAULT_SPECS.shelf_life,
    certification: product?.specs?.certification || DEFAULT_SPECS.certification,
    origin_text: product?.specs?.origin_text || DEFAULT_SPECS.origin_text,
    manufactured_by: product?.specs?.manufactured_by || DEFAULT_SPECS.manufactured_by,
    sensory_text: product?.specs?.sensory_text || DEFAULT_SPECS.sensory_text,
    sensory_tags:
      Array.isArray(product?.specs?.sensory_tags) && product.specs.sensory_tags.length > 0
        ? product.specs.sensory_tags
        : DEFAULT_SPECS.sensory_tags,
    shipping_text: product?.specs?.shipping_text || DEFAULT_SPECS.shipping_text,
    guarantee_text: product?.specs?.guarantee_text || DEFAULT_SPECS.guarantee_text,
  };

  const toggleSection = (section: string) => {
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  return (
    <section className="bg-white py-12 border-t border-[#cacacb] select-none">
      <div className="container mx-auto px-4 sm:px-8 lg:px-12 max-w-4xl">
        <h2 className="text-xl font-medium uppercase tracking-tight text-[#111111] mb-6">
          Product Specifications & Information
        </h2>

        <div className="divide-y divide-[#cacacb] border-t border-b border-[#cacacb]">
          {/* ROW 1: Product Details */}
          <div className="py-5">
            <button
              onClick={() => toggleSection('details')}
              className="w-full flex items-center justify-between text-left text-sm font-medium text-[#111111]"
            >
              <span>View Product Details & Ingredients</span>
              {openSections.details ? (
                <ChevronUp className="w-4 h-4 text-[#111111]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#111111]" />
              )}
            </button>
            {openSections.details && (
              <div className="pt-4 text-xs text-[#39393b] leading-relaxed space-y-3">
                <p>{s.details_summary}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 pt-2">
                  <div className="bg-[#f5f5f5] p-2.5 sm:p-3">
                    <span className="text-[10px] uppercase font-semibold text-[#707072] block">
                      Form
                    </span>
                    <span className="font-medium text-xs sm:text-sm text-[#111111]">
                      {s.form}
                    </span>
                  </div>
                  <div className="bg-[#f5f5f5] p-2.5 sm:p-3">
                    <span className="text-[10px] uppercase font-semibold text-[#707072] block">
                      Storage
                    </span>
                    <span className="font-medium text-xs sm:text-sm text-[#111111]">
                      {s.storage}
                    </span>
                  </div>
                  <div className="bg-[#f5f5f5] p-2.5 sm:p-3">
                    <span className="text-[10px] uppercase font-semibold text-[#707072] block">
                      Shelf Life
                    </span>
                    <span className="font-medium text-xs sm:text-sm text-[#111111]">
                      {s.shelf_life}
                    </span>
                  </div>
                  <div className="bg-[#f5f5f5] p-2.5 sm:p-3">
                    <span className="text-[10px] uppercase font-semibold text-[#707072] block">
                      Certification
                    </span>
                    <span className="font-medium text-xs sm:text-sm text-[#111111]">
                      {s.certification}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ROW 2: Origin & Process */}
          <div className="py-5">
            <button
              onClick={() => toggleSection('origin')}
              className="w-full flex items-center justify-between text-left text-sm font-medium text-[#111111]"
            >
              <span>Origin, Sourcing & Milling Process</span>
              {openSections.origin ? (
                <ChevronUp className="w-4 h-4 text-[#111111]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#111111]" />
              )}
            </button>
            {openSections.origin && (
              <div className="pt-4 text-xs text-[#39393b] leading-relaxed space-y-3">
                <p>{s.origin_text}</p>
                {s.manufactured_by && (
                  <p className="text-[#707072]">{s.manufactured_by}</p>
                )}
              </div>
            )}
          </div>

          {/* ROW 3: Sensory Profile */}
          <div className="py-5">
            <button
              onClick={() => toggleSection('sensory')}
              className="w-full flex items-center justify-between text-left text-sm font-medium text-[#111111]"
            >
              <span>Sensory & Aroma Profile</span>
              {openSections.sensory ? (
                <ChevronUp className="w-4 h-4 text-[#111111]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#111111]" />
              )}
            </button>
            {openSections.sensory && (
              <div className="pt-4 text-xs text-[#39393b] leading-relaxed">
                <p className="mb-3">{s.sensory_text}</p>
                <div className="flex flex-wrap gap-2">
                  {s.sensory_tags.map((tag, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1 bg-[#f5f5f5] text-[#111111] text-[11px] font-medium rounded-full"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ROW 4: Shipping & Returns */}
          <div className="py-5">
            <button
              onClick={() => toggleSection('shipping')}
              className="w-full flex items-center justify-between text-left text-sm font-medium text-[#111111]"
            >
              <span>Shipping, Delivery & Quality Guarantee</span>
              {openSections.shipping ? (
                <ChevronUp className="w-4 h-4 text-[#111111]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#111111]" />
              )}
            </button>
            {openSections.shipping && (
              <div className="pt-4 text-xs text-[#39393b] leading-relaxed space-y-2">
                <p>{s.shipping_text}</p>
                {s.guarantee_text && (
                  <p className="text-[#707072]">{s.guarantee_text}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

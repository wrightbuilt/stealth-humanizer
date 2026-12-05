'use client';

import { Settings as SettingsIcon, Shield, Check } from 'lucide-react';
import { WEB_PROVIDERS, ACADEMIC_PROVIDER } from '@/lib/providers';

interface SettingsProps {
  showToast: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  academicEnabled?: boolean;
}

// Homelab deployment: there are no user-supplied API keys. The server holds the
// LiteLLM key and every request goes to the in-cluster LiteLLM proxy, so
// upstream's key management (quick setup, per-provider keys, key testing) is
// replaced by a read-only view of the available models.
export default function Settings({ academicEnabled = false }: SettingsProps) {
  const PROVIDERS = academicEnabled ? [...WEB_PROVIDERS, ACADEMIC_PROVIDER] : WEB_PROVIDERS;
  return (
    <div className="space-y-6 animate-fade-in max-w-4xl mx-auto">
      <div>
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-accent-400" /> Settings
        </h2>
        <p className="text-dark-400 mt-1">Models available on this deployment</p>
      </div>

      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-4 flex items-start gap-3">
        <Shield className="w-5 h-5 text-accent-400 flex-shrink-0 mt-0.5" />
        <div>
          {academicEnabled ? (
            <>
              <p className="text-sm text-dark-200">No API key is needed.</p>
              <p className="text-xs text-dark-400 mt-1">
                The Homelab LiteLLM models send text only to the in-cluster LiteLLM proxy.
                Stealth Pro Academic sends text to the Google Cloud Translation API.
                No other external AI providers or detectors are used.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-dark-200">All models run through the homelab LiteLLM proxy. No API key is needed.</p>
              <p className="text-xs text-dark-400 mt-1">Text is sent only to the in-cluster proxy; no external AI providers or detectors are used.</p>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3">
        {PROVIDERS.map(provider => (
          <div key={provider.id} className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-4">
            <div className="flex items-center gap-2">
              <h4 className="font-medium text-white">{provider.name}</h4>
              <Check className="w-4 h-4 text-green-400" />
            </div>
            <p className="text-sm text-dark-400 mt-1">{provider.description}</p>
            <p className="text-xs text-dark-500 mt-1">Model: {provider.defaultModel}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

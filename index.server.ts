import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  accountsAdd,
  accountsList,
  accountsRemove,
  accountsSetActive,
  accountsSignIn,
  DEFAULT_ACCOUNT_ID,
} from "./shared/accounts";
import { mcpLazyProxySettings, stallRecoverySettings, usageQuotaSettings } from "./shared/settings";
import {
  addAccount,
  listAccounts,
  multiAccountSupported,
  primeAccountKeychains,
  readAccounts,
  removeAccount,
  setActive,
} from "./server/accounts";
import { launchSignIn } from "./server/signin";
import {
  createMcpProxySettingsStore,
  createRecoverySettingsStore,
  createUsageSettingsStore,
} from "./server/settings-store";
import { CUSTOM_PROVIDER_ID, DEFAULT_PROVIDER_ID, provider } from "./server/provider";
import { Usage } from "./server/usage";

export default function contribute(server: PluginServerContext) {
  const recoverySettings = server.registerSettings(stallRecoverySettings);
  const settingsStore = createRecoverySettingsStore(recoverySettings);
  const usageSettings = server.registerSettings(usageQuotaSettings);
  const usageSettingsStore = createUsageSettingsStore(usageSettings);
  const usage = new Usage({ settingsStore: usageSettingsStore });
  const mcpProxyStore = createMcpProxySettingsStore(server.registerSettings(mcpLazyProxySettings));

  // Warm the macOS keychain before any agy launch; a cold securityd read after reboot
  // otherwise exceeds agy's keyring timeout and fails the first auth attempt.
  try {
    primeAccountKeychains();
  } catch {
    // Warm-up must never block plugin registration.
  }

  server.registerUsageSource(usage.registration());
  server.registerUsageSource(usage.registration(CUSTOM_PROVIDER_ID));
  server.registerProvider(provider({ settingsStore, mcpProxyStore }));
  server.registerProvider(
    provider({
      id: CUSTOM_PROVIDER_ID,
      label: "Better Paseo Antigravity (Custom)",
      description:
        "Optional second Antigravity provider activated when configured under agents.providers in ~/.paseo/config.json (for a custom CLI wrapper, ACP proxy, or secondary profile). Reuses all Better Paseo Antigravity hardening.",
      requiresConfiguration: true,
      settingsStore,
      mcpProxyStore,
    }),
  );

  // One pinned provider per stored non-default account, so each account has its own
  // model-picker entry. Providers register at plugin load: a newly added account
  // appears after a plugin reload.
  for (const account of listAccounts()) {
    if (account.id === DEFAULT_ACCOUNT_ID) continue;
    const id = `${DEFAULT_PROVIDER_ID}-account-${account.id}`;
    server.registerProvider(
      provider({
        id,
        label: `Better Paseo Antigravity (${account.name})`,
        description: `Pinned to the "${account.name}" account; follows that account regardless of the active account.`,
        pinnedAccountId: account.id,
        settingsStore,
        mcpProxyStore,
      }),
    );
    server.registerUsageSource(
      usage.registration(id, { id: account.id, name: account.name }),
    );
  }

  server.handle(accountsList, () => ({
    active: readAccounts().active,
    accounts: listAccounts(),
    multiAccount: multiAccountSupported(),
  }));

  server.handle(accountsSetActive, ({ id }) => {
    setActive(id);
    return { active: readAccounts().active };
  });

  server.handle(accountsAdd, ({ name }) => {
    const account = addAccount(name);
    return { id: account.id, name: account.name };
  });

  server.handle(accountsRemove, ({ id }) => {
    removeAccount(id);
    usage.forgetAccount(id);
    return { removed: id, active: readAccounts().active };
  });

  server.handle(accountsSignIn, ({ id }) => launchSignIn(id));

  return () => {
    usage.dispose();
    settingsStore.dispose();
    usageSettingsStore.dispose();
    mcpProxyStore.dispose();
  };
}

<template>
  <div v-if="migrationState.status === 'running'" class="migration-banner banner-info">
    {{
      t('common.status.migrating', {
        processed: migrationState.processed,
        total: migrationState.total
      })
    }}
  </div>
  <div v-else-if="migrationState.status === 'error'" class="migration-banner banner-error">
    {{ migrationState.error || t('errors.ERR_UNKNOWN') }}
  </div>
</template>

<script setup lang="ts">
import { useBridge } from '@/bridge'
import { t } from '@/i18n'

const { migrationState } = useBridge()
</script>

<style scoped>
.migration-banner {
  padding: 8px 16px;
  font-size: 0.84rem;
  font-weight: 500;
  text-align: center;
}

.banner-info {
  background: var(--panel-info-bg);
  border-bottom: 1px solid var(--panel-info-border);
  color: var(--panel-info-text);
}

.banner-error {
  background: var(--panel-error-bg);
  border-bottom: 1px solid var(--panel-error-border);
  color: var(--color-danger);
}
</style>

<template>
  <div class="settings-view">
    <h2 class="page-title">{{ t('settings.title') }}</h2>

    <SourcesSettingsSection />
    <LanguageSettingsSection />
    <NavigationSettingsSection />

    <section class="settings-section fmo-card">
      <div class="section-head">
        <h3 class="section-title">{{ t('settings.sections.theme') }}</h3>
        <router-link to="/themes" class="fmo-btn fmo-btn-sm">
          {{ t('nav.theme') }} &rarr;
        </router-link>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useBridge } from '@/bridge'
import { t } from '@/i18n'
import LanguageSettingsSection from './LanguageSettingsSection.vue'
import NavigationSettingsSection from './NavigationSettingsSection.vue'
import SourcesSettingsSection from './SourcesSettingsSection.vue'

const bridge = useBridge()

onMounted(async () => {
  await bridge.init()
})
</script>

<style scoped>
.page-title {
  margin: 0 0 12px 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.settings-section {
  padding: 16px;
  margin-bottom: 14px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}
</style>

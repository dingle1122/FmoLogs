<template>
  <div class="settings-view">
    <div class="settings-content">
      <!-- 设置 -->
      <div class="tab-content">
        <!-- FMO地址管理 -->
        <div class="setting-group">
          <div class="setting-item">
            <span class="setting-label">{{ t('settings.sections.fmoAddress') }}</span>
            <div class="setting-actions">
              <!-- 多选同步开关 -->
              <div v-if="addressList.length > 0" class="multi-select-toggle">
                <span class="toggle-label">{{ t('settings.fmo.multiSelect') }}</span>
                <label class="toggle-switch">
                  <input
                    id="multi-select-toggle"
                    type="checkbox"
                    :checked="multiSelectMode"
                    @change="handleMultiSelectToggle($event.target.checked)"
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>
              <button
                v-if="addressList.length > 0"
                class="btn-text-danger"
                @click="handleClearAllAddresses"
              >
                <span class="text-desktop">{{ t('settings.fmo.clearAllDesktop') }}</span>
                <span class="text-mobile">{{ t('settings.fmo.clearAllMobile') }}</span>
              </button>
              <button class="btn-add" @click="showAddForm">
                <span class="text-desktop">{{ t('settings.fmo.addDesktop') }}</span>
                <span class="text-mobile">{{ t('settings.fmo.addMobile') }}</span>
              </button>
            </div>
          </div>

          <!-- 地址列表 -->
          <div v-if="addressList.length > 0" class="address-list">
            <div
              v-for="(addr, index) in addressList"
              :key="addr.id"
              class="address-card"
              :class="{
                active: multiSelectMode
                  ? selectedAddressIds.includes(addr.id)
                  : addr.id === activeAddressId,
                connecting: connectingId === addr.id,
                'menu-open': openAddressMenuId === addr.id
              }"
              @click="handleSelectAddress(addr.id)"
            >
              <!-- 连接状态灯 -->
              <div class="address-status">
                <span v-if="connectingId === addr.id" class="status-connecting"></span>
                <span
                  v-else-if="
                    multiSelectMode
                      ? selectedAddressIds.includes(addr.id)
                      : addr.id === activeAddressId
                  "
                  class="status-active"
                ></span>
                <span v-else class="status-inactive"></span>
              </div>
              <div class="address-info">
                <div class="address-name">
                  <!-- 服务器数字 ID 标签 -->
                  <span class="server-id-tag">
                    {{ getServerNumId(addr, index) }}
                  </span>
                  <span class="address-name-text" :title="addr.name">{{ addr.name }}</span>
                  <!-- 主服务器标签 -->
                  <span
                    v-if="multiSelectMode && addr.id === activeAddressId"
                    class="primary-badge"
                    >{{ t('settings.fmo.primaryBadge') }}</span
                  >
                </div>
                <div class="address-url">{{ addr.protocol }}://{{ addr.host }}</div>
                <div class="address-user-info">
                  <!-- 设备类型标签（FMO / PP 平级展示） -->
                  <span
                    class="address-tag device-type-badge"
                    :class="addr.sourceType === 'passport' ? 'is-passport' : 'is-fmo'"
                    >{{
                      addr.sourceType === 'passport'
                        ? t('settings.fmo.typePassportShort')
                        : t('settings.fmo.typeFmo')
                    }}</span
                  >
                  <span v-if="addr.userInfo?.callsign" class="address-tag user-callsign">{{
                    addr.userInfo.callsign
                  }}</span>
                  <span v-if="addr.userInfo?.uid" class="address-tag user-uid"
                    >UID: {{ addr.userInfo.uid }}</span
                  >
                  <span v-else-if="addr.userInfo?.grid" class="address-tag user-uid">{{
                    addr.userInfo.grid
                  }}</span>
                </div>
              </div>
              <div class="address-actions" @click.stop>
                <button
                  type="button"
                  class="btn-icon"
                  :class="{ 'btn-icon-loading': refreshingIds.has(addr.id) }"
                  :title="t('settings.fmo.refreshUserInfo')"
                  :disabled="refreshingIds.has(addr.id)"
                  @click="handleRefreshUserInfo(addr.id)"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                    <path
                      d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"
                    />
                  </svg>
                </button>
                <div class="address-more-menu">
                  <button
                    type="button"
                    class="btn-icon"
                    :class="{ 'is-active': openAddressMenuId === addr.id }"
                    :title="t('settings.fmo.moreActions')"
                    aria-haspopup="menu"
                    :aria-expanded="openAddressMenuId === addr.id"
                    @click="toggleAddressMenu(addr.id, $event)"
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                      <path
                        d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"
                      />
                    </svg>
                  </button>
                  <div
                    v-if="openAddressMenuId === addr.id"
                    class="address-menu-panel"
                    :class="{ 'is-dropup': openAddressMenuUpward }"
                    role="menu"
                  >
                    <button
                      v-if="
                        multiSelectMode &&
                        selectedAddressIds.includes(addr.id) &&
                        addr.id !== activeAddressId
                      "
                      type="button"
                      class="address-menu-item"
                      role="menuitem"
                      :disabled="connectingId === addr.id"
                      @click="handleMenuSetPrimary(addr.id)"
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                        <path
                          d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"
                        />
                      </svg>
                      <span>{{ t('settings.fmo.setPrimary') }}</span>
                    </button>
                    <button
                      v-if="(addr.sourceType || 'fmo') === 'fmo'"
                      type="button"
                      class="address-menu-item"
                      role="menuitem"
                      @click="handleMenuOpenFmoPage(addr)"
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                        <path
                          d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"
                        />
                      </svg>
                      <span>{{ t('settings.fmo.openFmoPage') }}</span>
                    </button>
                    <button
                      type="button"
                      class="address-menu-item"
                      role="menuitem"
                      @click="handleMenuEditAddress(addr)"
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                        <path
                          d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"
                        />
                      </svg>
                      <span>{{ t('settings.fmo.edit') }}</span>
                    </button>
                    <div class="address-menu-divider"></div>
                    <button
                      type="button"
                      class="address-menu-item is-danger"
                      role="menuitem"
                      @click="handleMenuDeleteAddress(addr.id)"
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                        <path
                          d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"
                        />
                      </svg>
                      <span>{{ t('settings.fmo.delete') }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 无地址时的提示 -->
          <div v-else class="no-address">
            <p>{{ t('settings.fmo.emptyHint') }}</p>
          </div>

          <!-- 操作按钮 -->
          <div
            v-if="
              addressList.length > 0 &&
              (multiSelectMode
                ? selectedSyncableAddresses.length > 0
                : activeSourceType !== 'passport')
            "
            class="setting-item-buttons"
          >
            <select
              id="sync-days"
              v-model.number="syncDays"
              class="sync-days-select"
              :disabled="syncing"
            >
              <option :value="1">{{ t('settings.fmo.syncDaysToday') }}</option>
              <option :value="3">{{ t('settings.fmo.syncDaysRecent', { days: 3 }) }}</option>
              <option :value="7">{{ t('settings.fmo.syncDaysRecent', { days: 7 }) }}</option>
              <option :value="30">{{ t('settings.fmo.syncDaysRecent', { days: 30 }) }}</option>
            </select>
            <button
              class="btn-secondary"
              :disabled="
                (multiSelectMode ? selectedSyncableAddresses.length === 0 : !fmoAddress) || syncing
              "
              @click="handleSyncDays"
            >
              {{ getSyncDaysButtonText }}
            </button>
          </div>
          <div
            v-if="
              addressList.length > 0 &&
              (multiSelectMode
                ? selectedSyncableAddresses.length > 0
                : activeSourceType !== 'passport')
            "
            class="setting-item-buttons"
          >
            <button
              class="btn-secondary"
              :disabled="
                (multiSelectMode ? selectedSyncableAddresses.length === 0 : !fmoAddress) || syncing
              "
              @click="handleSyncIncremental"
            >
              {{ getSyncIncrementalButtonText }}
            </button>
            <button
              class="btn-secondary"
              :disabled="
                (multiSelectMode ? selectedSyncableAddresses.length === 0 : !fmoAddress) || syncing
              "
              @click="handleSyncFull"
            >
              {{ getSyncFullButtonText }}
            </button>
          </div>
          <div
            v-if="addressList.length > 0 && activeSourceType !== 'passport'"
            class="setting-item-buttons setting-item-buttons-full"
          >
            <button
              class="btn-ghost btn-backup-progress"
              :class="{
                'is-busy': backupBusy,
                'is-error': !!backupError,
                'is-disabled': (!fmoAddress || syncing) && !backupBusy
              }"
              :disabled="!fmoAddress || syncing || backupBusy"
              :style="{ '--backup-progress': `${backupProgressPercent}%` }"
              @click="$emit('backup-logs')"
            >
              <span class="btn-backup-progress-fill"></span>
              <span class="btn-backup-progress-label">{{ backupButtonText }}</span>
            </button>
          </div>
          <div v-if="syncStatus" class="sync-status">
            {{ syncStatus }}
          </div>
        </div>

        <!-- 播放设置 -->
        <div class="setting-group-audio">
          <div class="setting-group-title">{{ t('realtime.audio.volume') }}</div>
          <div class="setting-item">
            <label class="setting-label-normal">{{ t('realtime.audio.volume') }}</label>
            <div class="volume-control">
              <button
                type="button"
                class="volume-step-btn"
                aria-label="-5%"
                :disabled="audioVolume <= 0"
                @click="adjustVolume(-5)"
              >
                −
              </button>
              <input
                type="range"
                min="0"
                max="200"
                step="1"
                :value="audioVolume"
                class="volume-slider"
                :style="{
                  background: `linear-gradient(to right, var(--color-primary) 0%, var(--color-primary) ${audioVolume / 2}%, var(--border-primary) ${audioVolume / 2}%, var(--border-primary) 100%)`
                }"
                @touchstart.passive="handleVolumeTouchStart"
                @touchmove.passive="handleVolumeTouchMove"
                @touchend="handleVolumeTouchEnd"
                @touchcancel="handleVolumeTouchEnd"
                @input="handleVolumeChange"
              />
              <button
                type="button"
                class="volume-step-btn"
                aria-label="+5%"
                :disabled="audioVolume >= 200"
                @click="adjustVolume(5)"
              >
                +
              </button>
              <span class="volume-value">{{ audioVolume }}%</span>
            </div>
          </div>
        </div>

        <!-- 界面语言（i18n） -->
        <div class="setting-group-audio">
          <div class="setting-group-title">{{ t('settings.sections.language') }}</div>
          <div class="setting-item">
            <label class="setting-label-normal">{{ t('settings.language.label') }}</label>
            <select
              class="sync-days-select"
              :value="localePreference"
              @change="handleLocaleChange($event.target.value)"
            >
              <option value="auto">{{ t('settings.language.auto') }}</option>
              <option value="zh-CN">{{ t('settings.language.zhCN') }}</option>
              <option value="en-US">{{ t('settings.language.enUS') }}</option>
            </select>
          </div>
        </div>

        <!-- 自定义导航栏 -->
        <div class="setting-group-audio">
          <div class="setting-item">
            <span class="setting-group-title setting-group-title-inline">{{
              t('settings.sections.navigation')
            }}</span>
            <button class="btn-secondary nav-reset-btn" @click="navConfigEditorRef?.reset()">
              {{ t('settings.navigation.resetDefault') }}
            </button>
          </div>
          <NavConfigEditor ref="navConfigEditorRef" />
        </div>

        <!-- 应用更新 -->
        <div v-if="androidUpdateEnabled" class="setting-group-update">
          <div class="setting-group-title">{{ t('settings.sections.update') }}</div>
          <div class="update-version-row">
            <span class="update-version-label">{{ t('misc.about.version') }}</span>
            <span class="update-version-value">{{ currentAppVersion }}</span>
          </div>
          <div v-if="updateVisible" class="update-progress-card">
            <div class="update-progress-header">
              <div class="update-progress-title">{{ updateTitle }}</div>
              <div class="update-progress-status">{{ updateStatusText }}</div>
            </div>
            <div class="update-progress-subtitle">{{ updateMessage }}</div>
            <div class="update-progress-bar">
              <div class="update-progress-bar-fill" :style="{ width: `${updatePercent}%` }"></div>
            </div>
            <div class="update-progress-meta">
              <span>{{ updatePercent }}%</span>
              <span>{{ updateBytesText }}</span>
            </div>
          </div>
          <div class="setting-item-data-row">
            <button
              class="btn-secondary"
              :disabled="checkingUpdate && !isUpdateDownloading()"
              @click="handleCheckUpdate"
            >
              {{ updateButtonText }}
            </button>
          </div>
        </div>

        <!-- 数据管理 -->
        <div class="setting-group-data">
          <div class="setting-item-data-header">
            <span class="setting-label">{{ t('settings.sections.data') }}</span>
          </div>
          <div v-if="!isLegacyAndroidRuntime" class="setting-item-data-row">
            <button class="btn-primary btn-full" @click="$emit('select-files')">
              {{ t('settings.data.importFmoLogs') }}
            </button>
          </div>
          <div v-if="!isLegacyAndroidRuntime" class="setting-item-data-row">
            <button class="btn-secondary" :disabled="!dbLoaded" @click="$emit('export-data')">
              {{ t('settings.data.exportDb') }}
            </button>
            <button class="btn-secondary" :disabled="!dbLoaded" @click="$emit('export-fmo-zip')">
              {{ t('settings.data.exportFmoZip') }}
            </button>
          </div>
          <div v-if="!isLegacyAndroidRuntime" class="setting-item-data-row">
            <button class="btn-secondary" :disabled="!dbLoaded" @click="$emit('export-adif')">
              {{ t('settings.data.exportAdif') }}
            </button>
          </div>
          <div v-if="dbLoaded" class="setting-item-data-clear setting-item-data-clear-mt">
            <div class="data-clear-info">
              <div class="data-action-content">
                <span class="data-action-desc">{{ t('settings.data.clearLogsDesc') }}</span>
              </div>
              <button class="btn-danger" @click="$emit('clear-all-data')">
                {{ t('settings.data.clearLogsBtn') }}
              </button>
            </div>
          </div>
          <div v-if="dbLoaded" class="setting-item-data-clear setting-item-data-clear-mt">
            <div class="grid-cache-info">
              <div class="data-action-content">
                <span class="grid-cache-desc">{{ t('settings.data.repairDesc') }}</span>
              </div>
              <button class="btn-secondary" :disabled="repairingData" @click="$emit('repair-data')">
                {{ repairingData ? t('settings.data.repairing') : t('settings.data.repairBtn') }}
              </button>
            </div>
          </div>
          <div class="setting-item-data-clear setting-item-data-clear-mt">
            <div class="grid-cache-info">
              <span class="grid-cache-desc">{{ t('settings.data.clearGridCacheDesc') }}</span>
              <button class="btn-secondary" @click="handleClearGridCache">
                {{ t('settings.data.clearGridCacheBtn') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 地址编辑弹框：Teleport 到 body，避免受 MainLayout content-area 的 transform 影响 -->
    <Teleport to="body">
      <div
        v-if="showAddressDialog"
        class="modal-overlay-common modal-overlay-short-fullscreen dialog-overlay"
        @click.self="cancelAddressDialog"
      >
        <div class="dialog modal-panel-common">
          <div class="dialog-header modal-header-common">
            <span class="dialog-title">{{
              editingId ? t('settings.fmo.dialogEditTitle') : t('settings.fmo.dialogAddTitle')
            }}</span>
            <button class="close-btn" @click="cancelAddressDialog">&times;</button>
          </div>
          <div class="dialog-body">
            <div class="form-group">
              <label class="form-label">{{ t('settings.fmo.deviceTypeLabel') }}</label>
              <select
                id="address-source-type"
                :value="formData.sourceType"
                class="form-input"
                @change="handleSourceTypeChange($event.target.value)"
              >
                <option value="fmo">{{ t('settings.fmo.typeFmo') }}</option>
                <option value="passport">{{ t('settings.fmo.typePassport') }}</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">{{ t('settings.fmo.nameOptional') }}</label>
              <input
                id="address-name"
                v-model="formData.name"
                type="text"
                :placeholder="t('settings.fmo.namePlaceholder')"
                class="form-input"
              />
            </div>
            <div class="form-group">
              <label class="form-label">{{ t('settings.fmo.addressLabel') }}</label>
              <div class="form-row">
                <select id="address-protocol" v-model="formData.protocol" class="protocol-select">
                  <template v-if="formData.sourceType === 'passport'">
                    <option value="http">http://</option>
                    <option value="https">https://</option>
                  </template>
                  <template v-else>
                    <option value="ws">ws://</option>
                    <option value="wss">wss://</option>
                  </template>
                </select>
                <input
                  id="address-host"
                  v-model="formData.host"
                  type="text"
                  :placeholder="
                    formData.sourceType === 'passport'
                      ? t('settings.fmo.hostPlaceholderPassport')
                      : isMobileDevice
                        ? t('settings.fmo.hostPlaceholderMobile')
                        : t('settings.fmo.hostPlaceholderDesktop')
                  "
                  class="form-input-flex"
                />
              </div>
            </div>
            <div v-if="!isMobileDevice && formData.sourceType !== 'passport'" class="form-hint">
              {{ t('settings.fmo.mdnsHintPrefix') }}<code>fmo.local</code
              >{{ t('settings.fmo.mdnsHintSuffix') }}
            </div>
            <div v-if="formData.sourceType === 'passport'" class="form-hint">
              {{ t('settings.fmo.passportNoQsoSyncHint') }}
            </div>
            <div v-if="formError" class="form-error">
              {{ formError }}
            </div>
          </div>
          <div class="dialog-footer modal-footer-common">
            <button class="btn-secondary" :disabled="formValidating" @click="cancelAddressDialog">
              {{ t('common.actions.cancel') }}
            </button>
            <button class="btn-primary" :disabled="formValidating" @click="submitAddressForm">
              {{ formValidating ? t('settings.fmo.validating') : t('common.actions.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
    <!-- FMO 页面预览弹框 -->
    <Teleport to="body">
      <div
        v-if="showFmoPreview"
        class="modal-overlay-common dialog-overlay"
        @click.self="closeFmoPreview"
      >
        <div class="fmo-preview-dialog modal-panel-common">
          <div class="fmo-preview-toolbar">
            <button
              class="btn-icon"
              :title="t('settings.fmo.previewBack')"
              @click="fmoPreviewGoBack"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6z" />
              </svg>
            </button>
            <div class="fmo-preview-toolbar-spacer"></div>
            <button
              class="btn-icon"
              :title="t('settings.fmo.previewOpenExternal')"
              @click="openFmoExternal"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path
                  d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"
                />
              </svg>
            </button>
            <button class="close-btn" @click="closeFmoPreview">&times;</button>
          </div>
          <div class="fmo-preview-body">
            <iframe
              :key="fmoPreviewKey"
              ref="fmoPreviewIframe"
              :src="fmoPreviewUrl"
              class="fmo-preview-iframe"
              referrerpolicy="no-referrer"
              sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-modals"
              @load="onFmoIframeLoad"
            ></iframe>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue'
import packageInfo from '../../package.json'
import { normalizeHost } from '../utils/urlUtils'
import confirmDialog from '../composables/useConfirm'
import toast from '../composables/useToast'
import { clearGridCache } from '@/platform/gridService'
import { useLocale, ensureFmoRpcConnected } from '@/bridge'
import NavConfigEditor from '../components/settings/NavConfigEditor.vue'

const { preference: localePreference, t, setLocale } = useLocale()
const navConfigEditorRef = ref(null)
async function handleLocaleChange(val) {
  await setLocale(val)
}
import { useModalBackHandler, registerModal } from '../composables/useModalBackHandler'
import { isLegacyAndroidWebView } from '../platform/runtime'
import {
  cancelAndroidUpdate,
  checkForAndroidUpdate,
  getUpdateProgressText,
  isAndroidUpdateEnabled,
  isUpdateDownloading,
  installDownloadedAndroidUpdate,
  resetUpdateState,
  updateState
} from '@/features/misc/updateService'

const props = defineProps({
  dbLoaded: {
    type: Boolean,
    default: false
  },
  fmoAddress: {
    type: String,
    default: ''
  },
  protocol: {
    type: String,
    default: 'ws'
  },
  addressList: {
    type: Array,
    default: () => []
  },
  activeAddressId: {
    type: String,
    default: null
  },
  syncing: {
    type: Boolean,
    default: false
  },
  syncStatus: {
    type: String,
    default: ''
  },
  multiSelectMode: {
    type: Boolean,
    default: false
  },
  selectedAddressIds: {
    type: Array,
    default: () => []
  },
  multiSyncProgress: {
    type: Object,
    default: () => ({ current: 0, total: 0, currentName: '', results: [] })
  },
  audioVolume: {
    type: Number,
    default: 100
  },
  backupBusy: {
    type: Boolean,
    default: false
  },
  backupProgress: {
    type: Number,
    default: 0
  },
  backupStatusText: {
    type: String,
    default: ''
  },
  backupError: {
    type: String,
    default: ''
  },
  repairingData: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'select-files',
  'export-data',
  'export-fmo-zip',
  'export-adif',
  'sync-days',
  'sync-incremental',
  'sync-full',
  'backup-logs',
  'repair-data',
  'clear-all-data',
  'add-address',
  'update-address',
  'delete-address',
  'select-address',
  'clear-all-addresses',
  'refresh-user-info',
  'update:multiSelectMode',
  'toggle-address-selection',
  'sync-multiple',
  'validate-and-select',
  'update-audio-volume'
])

const connectingId = ref(null)
const refreshingIds = ref(new Set())
const checkingUpdate = ref(false)
const androidUpdateEnabled = isAndroidUpdateEnabled()
const isLegacyAndroidRuntime = computed(() => isLegacyAndroidWebView())
const updateButtonText = computed(() =>
  isUpdateDownloading()
    ? t('settings.update.stopUpdate')
    : updateState.downloadable
      ? t('settings.update.clickUpdate')
      : checkingUpdate.value
        ? t('settings.update.checking')
        : t('settings.update.checkUpdate')
)
const updateVisible = computed(() => updateState.visible)
const updateTitle = computed(() => updateState.title || t('settings.update.defaultTitle'))
const updateMessage = computed(() => updateState.message || '')
const updatePercent = computed(() => updateState.percent || 0)
const currentAppVersion = computed(() => `v${packageInfo.version}`)
const updateStatusText = computed(() => {
  if (updateState.status === 'web-download') return t('settings.update.statusWebDownload')
  if (updateState.downloadable) return t('settings.update.statusDownloaded')
  if (updateState.phase === 'downloaded') return t('settings.update.statusDownloaded')
  if (updateState.phase === 'installing') return t('settings.update.statusInstalling')
  if (updateState.phase === 'downloading') return t('settings.update.statusDownloading')
  return t('settings.update.statusPending')
})
const updateBytesText = computed(() => getUpdateProgressText())

// 同步天数选择
const syncDays = ref(1)

// FMO 页面预览弹框状态
const showFmoPreview = ref(false)
const fmoPreviewUrl = ref('')
const fmoPreviewIframe = ref(null)
// 每次打开时递增，用作 iframe :key 强制重建，避免复用旧 DOM / 缓存
const fmoPreviewKey = ref(0)
// 可回退的 iframe 导航次数（首次 load 不计，每次额外 load / back 时修正）
const fmoBackableCount = ref(0)
let fmoIframeLoadCount = 0

function onFmoIframeLoad() {
  fmoIframeLoadCount += 1
  // 首次加载不算导航
  if (fmoIframeLoadCount > 1) {
    fmoBackableCount.value += 1
  }
}

function openFmoPage(addr) {
  const httpProtocol = addr.protocol === 'wss' || addr.protocol === 'https' ? 'https' : 'http'
  const host = normalizeHost(addr.host)
  // 追加时间戳强制重新请求，避免 WebView / 浏览器命中旧缓存
  const sep = host.includes('?') ? '&' : '?'
  const targetUrl = `${httpProtocol}://${host}${sep}_t=${Date.now()}`
  let parsedUrl
  try {
    parsedUrl = new URL(targetUrl)
  } catch {
    toast.error(t('settings.fmo.connectFailed'))
    return
  }
  if (
    (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') ||
    parsedUrl.origin === window.location.origin
  ) {
    toast.error(t('settings.fmo.connectFailed'))
    return
  }
  fmoPreviewUrl.value = parsedUrl.toString()
  fmoPreviewKey.value += 1
  fmoIframeLoadCount = 0
  fmoBackableCount.value = 0
  showFmoPreview.value = true
}

function closeFmoPreview() {
  showFmoPreview.value = false
  fmoPreviewUrl.value = ''
  fmoIframeLoadCount = 0
  fmoBackableCount.value = 0
}

function fmoPreviewGoBack() {
  const iframe = fmoPreviewIframe.value
  const win = iframe?.contentWindow
  // 优先尝试 iframe 自身的 history（同源 / 允许跨域后退时可用）
  if (win) {
    try {
      // 同源时可读 length；跨域读取会抛错，进入兜底
      if (typeof win.history.length === 'number' && win.history.length > 1) {
        win.history.back()
        if (fmoBackableCount.value > 0) fmoBackableCount.value -= 1
        return
      }
    } catch {
      // 跨域无法读 length，尝试直接 back
    }
    try {
      win.history.back()
      if (fmoBackableCount.value > 0) fmoBackableCount.value -= 1
      return
    } catch {
      // 跨域限制时不可调用 window.history.back()，否则会触发全局弹框返回拦截并直接关闭预览
    }
  }
}

function openFmoExternal() {
  if (!fmoPreviewUrl.value) return
  window.open(fmoPreviewUrl.value, '_blank', 'noopener,noreferrer')
}

// 地址编辑弹框状态
const showAddressDialog = ref(false)
let connectingTimer = null
const openAddressMenuId = ref(null)
const openAddressMenuUpward = ref(false)
const addressMenuOpen = computed(() => openAddressMenuId.value !== null)

// ---- 弹框返回键拦截 ----
useModalBackHandler([showFmoPreview, showAddressDialog, addressMenuOpen])

const _unregFmoPreview = registerModal(
  () => showFmoPreview.value,
  () => closeFmoPreview(),
  50
)
const _unregAddressDialog = registerModal(
  () => showAddressDialog.value,
  () => cancelAddressDialog(),
  50
)
const _unregAddressMenu = registerModal(
  () => openAddressMenuId.value !== null,
  () => closeAddressMenu(),
  45
)

function clearConnectingTimer() {
  if (connectingTimer) {
    clearTimeout(connectingTimer)
    connectingTimer = null
  }
}

function handleDocumentClick(event) {
  const target = event.target
  if (target instanceof Element && target.closest('.address-more-menu')) return
  event.preventDefault()
  event.stopPropagation()
  closeAddressMenu()
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape') {
    closeAddressMenu()
  }
}

function bindAddressMenuListeners() {
  document.addEventListener('click', handleDocumentClick, true)
  document.addEventListener('keydown', handleDocumentKeydown)
}

function unbindAddressMenuListeners() {
  document.removeEventListener('click', handleDocumentClick, true)
  document.removeEventListener('keydown', handleDocumentKeydown)
}

function closeAddressMenu() {
  if (openAddressMenuId.value === null) return
  openAddressMenuId.value = null
  openAddressMenuUpward.value = false
  unbindAddressMenuListeners()
}

function toggleAddressMenu(id, event) {
  if (openAddressMenuId.value === id) {
    closeAddressMenu()
    return
  }
  let upward = false
  const trigger = event?.currentTarget
  if (trigger instanceof Element && typeof window !== 'undefined') {
    const rect = trigger.getBoundingClientRect()
    const bottomSpace = window.innerHeight - rect.bottom
    upward = bottomSpace < 200 && rect.top > bottomSpace
  }
  openAddressMenuUpward.value = upward
  const wasClosed = openAddressMenuId.value === null
  openAddressMenuId.value = id
  if (wasClosed) {
    bindAddressMenuListeners()
  }
}

function handleMultiSelectToggle(checked) {
  closeAddressMenu()
  emit('update:multiSelectMode', checked)
}

onUnmounted(() => {
  clearConnectingTimer()
  unbindAddressMenuListeners()
  _unregAddressMenu()
  _unregFmoPreview()
  _unregAddressDialog()
})

const editingId = ref(null)
const formData = ref({
  sourceType: 'fmo',
  name: '',
  host: '',
  protocol: 'ws'
})
const formValidating = ref(false)
const formError = ref('')

const activeSourceType = computed(() => {
  const active = props.addressList.find((a) => a.id === props.activeAddressId)
  return active?.sourceType === 'passport' ? 'passport' : 'fmo'
})

function handleSourceTypeChange(nextType) {
  const resolved = nextType === 'passport' ? 'passport' : 'fmo'
  formData.value.sourceType = resolved
  if (resolved === 'passport') {
    if (formData.value.protocol !== 'http' && formData.value.protocol !== 'https') {
      formData.value.protocol = 'http'
    }
    if (formData.value.host === 'fmo.local') {
      formData.value.host = ''
    }
  } else {
    if (formData.value.protocol !== 'ws' && formData.value.protocol !== 'wss') {
      formData.value.protocol = 'ws'
    }
    if (!formData.value.host && !isMobileDevice.value) {
      formData.value.host = 'fmo.local'
    }
  }
}

const isMobileDevice = computed(() => {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
})

const selectedSyncableAddresses = computed(() => {
  const selectedSet = new Set(props.selectedAddressIds)
  return props.addressList.filter(
    (addr) => selectedSet.has(addr.id) && (addr.sourceType || 'fmo') !== 'passport'
  )
})

// 同步按钮文本计算属性
const getSyncDaysButtonText = computed(() => {
  if (props.syncing) {
    if (
      props.multiSelectMode &&
      selectedSyncableAddresses.value.length > 1 &&
      props.multiSyncProgress.total > 0
    ) {
      return t('settings.fmo.syncingProgress', {
        current: props.multiSyncProgress.current,
        total: props.multiSyncProgress.total
      })
    }
    return t('settings.fmo.syncing')
  }
  if (props.multiSelectMode && selectedSyncableAddresses.value.length > 1) {
    return t('settings.fmo.syncSelectedCount', { count: selectedSyncableAddresses.value.length })
  }
  return syncDays.value === 1
    ? t('settings.fmo.syncToday')
    : t('settings.fmo.syncRecentDays', { days: syncDays.value })
})

const getSyncIncrementalButtonText = computed(() => {
  if (props.syncing) {
    if (
      props.multiSelectMode &&
      selectedSyncableAddresses.value.length > 1 &&
      props.multiSyncProgress.total > 0
    ) {
      return t('settings.fmo.syncingProgress', {
        current: props.multiSyncProgress.current,
        total: props.multiSyncProgress.total
      })
    }
    return t('settings.fmo.syncing')
  }
  if (props.multiSelectMode && selectedSyncableAddresses.value.length > 1) {
    return t('settings.fmo.syncIncrementalSelected', {
      count: selectedSyncableAddresses.value.length
    })
  }
  return t('settings.fmo.syncIncremental')
})

const getSyncFullButtonText = computed(() => {
  if (props.syncing) {
    if (
      props.multiSelectMode &&
      selectedSyncableAddresses.value.length > 1 &&
      props.multiSyncProgress.total > 0
    ) {
      return t('settings.fmo.syncingProgress', {
        current: props.multiSyncProgress.current,
        total: props.multiSyncProgress.total
      })
    }
    return t('settings.fmo.syncing')
  }
  if (props.multiSelectMode && selectedSyncableAddresses.value.length > 1) {
    return t('settings.fmo.syncFullSelected', { count: selectedSyncableAddresses.value.length })
  }
  return t('settings.fmo.syncFull')
})

const backupProgressPercent = computed(() => {
  const value = Number(props.backupProgress ?? 0)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
})

const backupButtonText = computed(() => {
  if (props.backupBusy) {
    if (props.backupError) return t('settings.fmo.backupFailed')
    if (props.backupStatusText) {
      if (backupProgressPercent.value > 0 && backupProgressPercent.value < 100) {
        return `${props.backupStatusText} ${backupProgressPercent.value}%`
      }
      return props.backupStatusText
    }
    return t('settings.fmo.backingUp')
  }
  return t('settings.fmo.backupLogs')
})

// 验证设备连接（FMO 走 WS RPC，Passport 走 HTTP /api/info）
async function validateConnection(host, proto, sourceType = 'fmo') {
  return ensureFmoRpcConnected(host, proto, sourceType)
}

function showAddForm() {
  closeAddressMenu()
  editingId.value = null
  formData.value = {
    sourceType: 'fmo',
    name: '',
    host: isMobileDevice.value ? '' : 'fmo.local',
    protocol: 'ws'
  }
  formError.value = ''
  showAddressDialog.value = true
}

function editAddress(addr) {
  editingId.value = addr.id
  const sourceType = addr.sourceType === 'passport' ? 'passport' : 'fmo'
  formData.value = {
    sourceType,
    name: addr.name,
    host: addr.host,
    protocol: addr.protocol || (sourceType === 'passport' ? 'http' : 'ws')
  }
  formError.value = ''
  showAddressDialog.value = true
}

let addressSubmitSeq = 0

function cancelAddressDialog() {
  addressSubmitSeq++
  formValidating.value = false
  showAddressDialog.value = false
  editingId.value = null
  formData.value = { sourceType: 'fmo', name: '', host: '', protocol: 'ws' }
  formError.value = ''
}

async function submitAddressForm() {
  const { sourceType, name, host, protocol } = formData.value
  const currentEditingId = editingId.value

  if (!host.trim()) {
    formError.value = t('settings.fmo.hostRequired')
    return
  }

  const seq = ++addressSubmitSeq
  formError.value = ''
  formValidating.value = true

  // 验证连接
  let isConnected = false
  try {
    isConnected = await validateConnection(host.trim(), protocol, sourceType)
  } catch {
    isConnected = false
  } finally {
    if (seq === addressSubmitSeq) {
      formValidating.value = false
    }
  }

  // 若校验期间弹框已关闭或发起新提交，直接放弃本次提交
  if (seq !== addressSubmitSeq || !showAddressDialog.value) return

  if (!isConnected) {
    formError.value = t('settings.fmo.connectFailed')
    return
  }

  // 连接成功，保存地址
  if (currentEditingId) {
    emit('update-address', {
      id: currentEditingId,
      sourceType,
      name: name.trim() || host.trim(),
      host: host.trim(),
      protocol
    })
  } else {
    emit('add-address', {
      sourceType,
      name: name.trim() || host.trim(),
      host: host.trim(),
      protocol
    })
  }

  // 关闭弹框并清空数据
  cancelAddressDialog()
}

async function handleSelectAddress(id) {
  closeAddressMenu()
  // 多选模式下，点击卡片切换选中/取消选中
  if (props.multiSelectMode) {
    const isCurrentlySelected = props.selectedAddressIds.includes(id)

    // 取消选中时：直接 toggle，无需验证
    if (isCurrentlySelected) {
      emit('toggle-address-selection', id)
      return
    }

    // 选中时：先验证连接
    const addr = props.addressList.find((a) => a.id === id)
    if (!addr) return

    connectingId.value = id

    // 调用父组件验证并选中，由父组件 finally 回调清理连接态
    emit('validate-and-select', {
      id,
      sourceType: addr.sourceType || 'fmo',
      host: addr.host,
      protocol: addr.protocol,
      onDone: () => {
        if (connectingId.value === id) {
          connectingId.value = null
        }
      }
    })
    return
  }

  // 单选模式下，切换主服务器
  if (id === props.activeAddressId || connectingId.value) return

  connectingId.value = id
  emit('select-address', id)

  // 超时后清除连接状态
  clearConnectingTimer()
  connectingTimer = setTimeout(() => {
    connectingTimer = null
    connectingId.value = null
  }, 6000)
}

function handleSetPrimary(id) {
  if (id === props.activeAddressId || connectingId.value) return
  connectingId.value = id
  emit('select-address', id)
  clearConnectingTimer()
  connectingTimer = setTimeout(() => {
    connectingTimer = null
    connectingId.value = null
  }, 6000)
}

async function handleDeleteAddress(id) {
  const confirmed = await confirmDialog.show(t('settings.fmo.confirmDeleteAddress'))
  if (confirmed) {
    emit('delete-address', id)
  }
}

function handleMenuSetPrimary(id) {
  closeAddressMenu()
  handleSetPrimary(id)
}

function handleMenuOpenFmoPage(addr) {
  closeAddressMenu()
  openFmoPage(addr)
}

function handleMenuEditAddress(addr) {
  closeAddressMenu()
  editAddress(addr)
}

function handleMenuDeleteAddress(id) {
  closeAddressMenu()
  handleDeleteAddress(id)
}

async function handleClearAllAddresses() {
  closeAddressMenu()
  const confirmed = await confirmDialog.show(t('settings.fmo.confirmClearAllAddresses'))
  if (confirmed) {
    emit('clear-all-addresses')
  }
}

async function handleClearGridCache() {
  const confirmed = await confirmDialog.show(t('settings.data.confirmClearGridCache'))
  if (confirmed) {
    try {
      await clearGridCache()
      confirmDialog.show(t('settings.data.gridCacheCleared'))
    } catch (err) {
      confirmDialog.show(t('settings.data.clearGridCacheFailed', { reason: err.message }))
    }
  }
}

async function handleCheckUpdate() {
  if (isUpdateDownloading()) {
    await cancelAndroidUpdate()
    checkingUpdate.value = false
    return
  }
  if (updateState.downloadable) {
    await installDownloadedAndroidUpdate()
    return
  }
  if (checkingUpdate.value) return
  checkingUpdate.value = true
  try {
    resetUpdateState()
    await checkForAndroidUpdate()
  } finally {
    checkingUpdate.value = false
  }
}

async function handleRefreshUserInfo(id) {
  closeAddressMenu()
  const next = new Set(refreshingIds.value)
  next.add(id)
  refreshingIds.value = next
  emit('refresh-user-info', id, () => {
    const doneSet = new Set(refreshingIds.value)
    doneSet.delete(id)
    refreshingIds.value = doneSet
  })
}

// 同步按钮点击处理
async function handleSyncDays() {
  if (props.multiSelectMode) {
    const count = selectedSyncableAddresses.value.length
    if (count === 0) return
    if (count > 1) {
      const confirmed = await confirmDialog.show(
        t('settings.fmo.confirmSyncMultiDays', {
          count,
          days: syncDays.value
        })
      )
      if (!confirmed) return
    }
    emit('sync-multiple', { syncType: 'today', days: syncDays.value })
    return
  }
  // 单选模式
  emit('sync-days', syncDays.value)
}

async function handleSyncIncremental() {
  if (props.multiSelectMode) {
    const count = selectedSyncableAddresses.value.length
    if (count === 0) return
    const confirmed = await confirmDialog.show(
      count > 1
        ? t('settings.fmo.confirmSyncMultiIncremental', { count })
        : t('settings.fmo.confirmSyncIncremental')
    )
    if (confirmed) {
      emit('sync-multiple', { syncType: 'incremental', days: 1 })
    }
    return
  }
  // 单选模式
  const confirmed = await confirmDialog.show(t('settings.fmo.confirmSyncIncremental'))
  if (confirmed) {
    emit('sync-incremental')
  }
}

async function handleSyncFull() {
  if (props.multiSelectMode) {
    const count = selectedSyncableAddresses.value.length
    if (count === 0) return
    const confirmed = await confirmDialog.show(
      count > 1
        ? t('settings.fmo.confirmSyncMultiFull', { count })
        : t('settings.fmo.confirmSyncFull')
    )
    if (confirmed) {
      emit('sync-multiple', { syncType: 'full', days: 1 })
    }
    return
  }
  // 单选模式
  const confirmed = await confirmDialog.show(t('settings.fmo.confirmSyncFull'))
  if (confirmed) {
    emit('sync-full')
  }
}

// 暴露方法供父组件调用
// 根据地址获取服务器数字 ID 显示文本
function getServerNumId(address, index) {
  if (address.numId) return address.numId.toString()
  return (index + 1).toString()
}

const volumeTouchState = {
  active: false,
  confirmed: false,
  cancelled: false,
  startX: 0,
  startY: 0,
  savedVolume: 100
}

function handleVolumeTouchStart(e) {
  const touch = e.touches?.[0]
  if (!touch) return
  volumeTouchState.active = true
  volumeTouchState.confirmed = false
  volumeTouchState.cancelled = false
  volumeTouchState.startX = touch.clientX
  volumeTouchState.startY = touch.clientY
  volumeTouchState.savedVolume = props.audioVolume
}

function handleVolumeTouchMove(e) {
  if (!volumeTouchState.active || volumeTouchState.cancelled) return
  const touch = e.touches?.[0]
  if (!touch) return
  const dx = Math.abs(touch.clientX - volumeTouchState.startX)
  const dy = Math.abs(touch.clientY - volumeTouchState.startY)
  if (!volumeTouchState.confirmed) {
    if (dy >= 8 && dy >= dx) {
      volumeTouchState.cancelled = true
      if (e.target) {
        e.target.value = String(volumeTouchState.savedVolume)
      }
      emit('update-audio-volume', volumeTouchState.savedVolume)
    } else if (dx >= 8 && dx > dy) {
      volumeTouchState.confirmed = true
      if (e.target) {
        emit('update-audio-volume', Number(e.target.value))
      }
    }
  }
}

function handleVolumeTouchEnd(e) {
  if (!volumeTouchState.active) return
  if (!volumeTouchState.confirmed && e.target) {
    // 触摸模式下未发生明确横向拖动（误触或纵向滑动经过），恢复原音量
    e.target.value = String(volumeTouchState.savedVolume)
    emit('update-audio-volume', volumeTouchState.savedVolume)
  }
  volumeTouchState.active = false
  volumeTouchState.confirmed = false
  volumeTouchState.cancelled = false
}

function handleVolumeChange(e) {
  if (volumeTouchState.active) {
    if (volumeTouchState.cancelled || !volumeTouchState.confirmed) {
      e.target.value = String(volumeTouchState.savedVolume)
      return
    }
  }
  const value = Number(e.target.value)
  emit('update-audio-volume', value)
}

function adjustVolume(delta) {
  const next = Math.max(0, Math.min(200, Math.round(props.audioVolume + delta)))
  emit('update-audio-volume', next)
}
</script>

<style scoped>
.settings-view {
  height: 100%;
  overflow-y: auto;
  padding: 1.5rem;
}

.settings-content {
  max-width: 800px;
  margin: 0 auto;
}

.tab-content {
  animation: fadeIn 0.2s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.setting-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  margin-bottom: 1rem;
}

.setting-label {
  font-weight: 500;
}

.volume-control {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 180px;
}

.volume-step-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--border-primary);
  border-radius: 6px;
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 1rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
}

.volume-step-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.volume-slider {
  flex: 1;
  min-width: 80px;
  height: 4px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--border-primary);
  border-radius: 2px;
  outline: none;
  cursor: pointer;
  touch-action: pan-y;
}

.volume-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--component-settings-slider-thumb);
  cursor: pointer;
}

.volume-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--component-settings-slider-thumb);
  border: none;
  cursor: pointer;
}

.volume-value {
  min-width: 3em;
  text-align: right;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.setting-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.45rem;
  margin-left: auto;
  max-width: 100%;
}

.setting-info {
  margin-top: 1rem;
  color: var(--component-settings-info-text);
  font-size: 0.9rem;
}

.setting-select {
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  font-size: 0.9rem;
  background: var(--bg-input);
  color: var(--text-primary);
  cursor: pointer;
  min-width: 150px;
}

.setting-select:focus {
  outline: none;
}

.setting-group {
  margin-top: 0;
  padding-top: 0;
}

.setting-group-audio {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-light);
}

.setting-group-update {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-light);
}

.update-version-row {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.update-version-value {
  color: var(--text-primary);
  font-weight: 500;
}

.update-progress-card {
  margin-bottom: 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--border-primary);
  background: var(--bg-container);
}

.update-progress-header {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: center;
}

.update-progress-title {
  font-weight: 600;
}

.update-progress-status {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.update-progress-subtitle {
  margin-top: 0.35rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.update-progress-bar {
  margin-top: 0.75rem;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: var(--border-light);
  overflow: hidden;
}

.update-progress-bar-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-primary), var(--color-primary-hover));
  transition: width 0.2s ease;
}

.update-progress-meta {
  margin-top: 0.45rem;
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.setting-group-title {
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 0.75rem;
}

.setting-group-title-inline {
  margin-bottom: 0;
}

.nav-reset-btn {
  padding: 0.3rem 0.7rem;
  font-size: 0.8rem;
}

.setting-label-normal {
  font-weight: normal;
}

.setting-group-data {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-light);
}

.setting-item-data-header {
  margin-bottom: 0.75rem;
}

.setting-item-data-header .setting-label {
  font-weight: 500;
  color: var(--text-primary);
}

.setting-item-data-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.setting-item-data-row .btn-primary,
.setting-item-data-row .btn-secondary {
  flex: 1 1 140px;
  min-width: 0;
  white-space: normal;
  line-height: 1.3;
  word-break: break-word;
  text-align: center;
  padding: 0.5rem 0.75rem;
}

.setting-item-data-row .btn-full {
  width: 100%;
  flex: none;
}

.setting-item-data-clear {
  display: block;
  width: 100%;
}

.data-clear-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.75rem 1rem;
  background: var(--alpha-danger-08);
  border: 1px solid var(--alpha-danger-20);
  border-radius: 6px;
  gap: 1rem;
}

.setting-item-data-clear-mt {
  margin-top: 0.75rem;
}

.grid-cache-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.75rem 1rem;
  background: var(--alpha-warning-08);
  border: 1px solid var(--alpha-warning-25);
  border-radius: 6px;
  gap: 1rem;
}

.grid-cache-desc {
  font-size: 0.85rem;
  color: var(--color-warning);
  flex: 1;
}

.data-action-content {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  flex: 1;
}

.data-action-desc {
  font-size: 0.8rem;
}

.data-clear-info .data-action-desc {
  color: var(--color-danger);
}

.setting-item-data-clear .btn-secondary,
.setting-item-data-clear .btn-danger {
  white-space: nowrap;
  flex-shrink: 0;
}

.btn-add {
  padding: 0.4rem 0.8rem;
  font-size: 0.85rem;
  background: var(--bg-container);
  color: var(--component-settings-add-button-text);
  border: 1px solid var(--component-settings-add-button-border);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

@media (hover: hover) and (pointer: fine) {
  .btn-add:hover {
    background: var(--component-settings-add-button-hover-bg);
    color: var(--text-white);
  }
}

/* 地址列表 */
.address-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.address-card {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0.75rem 1rem;
  background: var(--bg-card);
  border: 1px solid var(--border-secondary);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

@media (hover: hover) and (pointer: fine) {
  .address-card:hover {
    border-color: var(--component-settings-address-hover-border);
    background: var(--component-settings-address-hover-bg);
  }
}

.address-card.active {
  border-color: var(--component-settings-address-active-border);
  background: var(--component-settings-address-active-bg);
}

.address-card.connecting {
  opacity: 0.7;
  cursor: wait;
}

.address-card.menu-open {
  z-index: 20;
}

.address-status {
  margin-right: 0.75rem;
}

.status-active,
.status-inactive,
.status-connecting {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.status-active {
  background: var(--component-settings-status-active-bg);
  box-shadow: 0 0 6px var(--component-settings-status-active-shadow);
}

.status-inactive {
  background: var(--border-primary);
}

.status-connecting {
  background: var(--component-settings-status-connecting-bg);
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 0.4;
  }
  50% {
    opacity: 1;
  }
}

.address-info {
  flex: 1;
  min-width: 0;
}

.address-name {
  display: flex;
  align-items: center;
  min-width: 0;
  font-weight: 500;
  color: var(--text-primary);
  font-size: 0.95rem;
  margin-bottom: 0.15rem;
}

.address-name-text {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.address-url {
  font-size: 0.8rem;
  color: var(--text-tertiary);
  font-family: var(--font-mono);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.address-user-info {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.25rem;
  flex-wrap: wrap;
}

.address-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 1.25rem;
  padding: 0 0.4rem;
  border: none;
  border-radius: 3px;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.device-type-badge.is-fmo {
  background: var(--component-settings-device-fmo-bg);
  color: var(--component-settings-device-fmo-text);
}

.device-type-badge.is-passport {
  background: var(--component-settings-device-passport-bg);
  color: var(--component-settings-device-passport-text);
}

.user-callsign {
  background: var(--component-settings-user-callsign-bg);
  color: var(--component-settings-user-callsign-text);
}

.user-uid {
  background: var(--component-settings-user-uid-bg);
  color: var(--component-settings-user-uid-text);
}

.address-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  margin-left: 0.5rem;
}

.address-more-menu {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.address-menu-panel {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  min-width: 6.2rem;
  padding: 0.3rem;
  display: flex;
  flex-direction: column;
  background: var(--bg-card);
  border: 1px solid var(--border-primary);
  border-radius: 8px;
  box-shadow: 0 6px 18px var(--shadow-modal);
}

.address-menu-panel.is-dropup {
  top: auto;
  bottom: calc(100% + 4px);
}

.address-menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.45rem 0.65rem;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-primary);
  font-size: 0.82rem;
  line-height: 1.25;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.address-menu-item svg {
  flex-shrink: 0;
  color: var(--text-secondary);
}

@media (hover: hover) and (pointer: fine) {
  .address-menu-item:hover:not(:disabled) {
    background: var(--bg-table-hover);
  }
}

.address-menu-item:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.address-menu-item.is-danger,
.address-menu-item.is-danger svg {
  color: var(--color-danger);
}

@media (hover: hover) and (pointer: fine) {
  .address-menu-item.is-danger:hover:not(:disabled) {
    background: var(--alpha-danger-08);
  }
}

.address-menu-divider {
  height: 1px;
  margin: 0.25rem 0.35rem;
  background: var(--border-light);
}

.btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.35rem;
  background: none;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  color: var(--text-tertiary);
  transition: all 0.2s;
  flex-shrink: 0;
}

@media (hover: hover) and (pointer: fine) {
  .btn-icon:hover {
    background: var(--bg-table-hover);
    color: var(--component-settings-icon-hover-text);
  }

  .btn-icon-danger:hover {
    color: var(--color-danger);
  }
}

.btn-icon.is-active {
  background: var(--bg-table-hover);
  color: var(--component-settings-icon-hover-text);
}

.btn-icon:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.btn-icon-loading svg {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.no-address {
  text-align: center;
  padding: 2rem;
  color: var(--text-tertiary);
  font-size: 0.9rem;
}

.setting-note {
  margin-top: 0.5rem;
  margin-bottom: 1rem;
  padding: 0.75rem;
  background-color: var(--panel-info-bg);
  border: 1px solid var(--panel-info-border);
  border-radius: 4px;
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.setting-note code {
  background-color: var(--panel-info-bg-hover);
  padding: 0.2rem 0.4rem;
  border-radius: 3px;
  font-family: var(--font-mono);
  color: var(--color-primary);
  border: 1px solid var(--panel-info-border-soft);
}

.setting-item-buttons {
  display: flex;
  flex-direction: row;
  gap: 0.8rem;
  margin-top: 0.8rem;
  padding-top: 0;
  border-top: none;
}

.setting-item-buttons:first-of-type {
  margin-top: 0;
}

.setting-item-buttons .btn-secondary {
  flex: 1;
  min-width: 0;
  white-space: normal;
  line-height: 1.25;
  padding: 0.5rem 0.65rem;
}

.setting-item-buttons .sync-days-select {
  flex: 1;
  min-width: 0;
}

.setting-item-buttons-full .btn-ghost {
  width: 100%;
}

.sync-days-select {
  padding: 0.5rem 0.8rem;
  font-size: 0.9rem;
  background: var(--bg-input);
  color: var(--text-primary);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  cursor: pointer;
  text-align: center;
}

.btn-ghost {
  padding: 0.4rem 1rem;
  font-size: 0.82rem;
  background: var(--color-transparent);
  color: var(--text-secondary);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
  letter-spacing: 0.02em;
}

@media (hover: hover) and (pointer: fine) {
  .btn-ghost:hover {
    color: var(--text-primary);
    border-color: var(--border-secondary);
    background: var(--bg-table-hover);
  }
}

.btn-ghost:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-backup-progress:disabled {
  opacity: 1;
}

.btn-backup-progress.is-disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-backup-progress {
  position: relative;
  overflow: hidden;
  min-height: 2.1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  line-height: 1.2;
}

.btn-backup-progress-fill {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  width: var(--backup-progress, 0%);
  background: var(--status-primary-shadow);
  transition: width 0.2s ease;
  pointer-events: none;
}

.btn-backup-progress.is-error .btn-backup-progress-fill {
  width: 100%;
  background: var(--alpha-danger-20);
}

.btn-backup-progress-label {
  position: relative;
  z-index: 1;
  white-space: nowrap;
}

.sync-days-select:focus {
  outline: none;
}

.sync-days-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sync-status {
  margin-top: 0.8rem;
  font-size: 0.85rem;
  color: var(--component-settings-sync-status-text);
  text-align: center;
}

.setting-item-danger {
  margin-top: 0;
  padding-top: 0;
}

.btn-primary {
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  background: var(--color-primary);
  color: var(--text-white);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .btn-primary:hover {
    background: var(--color-primary-hover);
  }
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-secondary {
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  background: var(--bg-container);
  color: var(--text-secondary);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .btn-secondary:hover {
    background: var(--bg-table-hover);
  }
}

.btn-secondary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-danger {
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  background: var(--color-danger);
  color: var(--text-white);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .btn-danger:hover {
    background: var(--color-danger-hover);
  }
}

.btn-text-danger {
  padding: 0.4rem 0.8rem;
  font-size: 0.85rem;
  background: none;
  color: var(--color-danger);
  border: none;
  cursor: pointer;
  transition: all 0.2s;
}

@media (hover: hover) and (pointer: fine) {
  .btn-text-danger:hover {
    color: var(--color-danger-hover);
    text-decoration: underline;
  }
}

/* 地址编辑弹框 */
.dialog-overlay {
  --modal-overlay-background: var(--alpha-black-50);
}

.dialog {
  background: var(--bg-card);
  border-radius: 8px;
  width: 420px;
  box-shadow: 0 4px 20px var(--shadow-modal);
  overflow: hidden;
}

.dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1rem;
  border-bottom: 1px solid var(--border-light);
}

.dialog-title {
  font-weight: 600;
  font-size: 1.1rem;
  color: var(--text-primary);
}

.dialog-body {
  padding: 1.25rem;
}

.form-group {
  margin-bottom: 1rem;
}

.form-group:last-of-type {
  margin-bottom: 0;
}

.form-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 0.5rem;
}

.form-row {
  display: flex;
  gap: 0.5rem;
}

.form-input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  font-size: 0.9rem;
  background: var(--bg-input);
  color: var(--text-primary);
}

.form-input:focus {
  outline: none;
  border-color: var(--component-settings-focus-border);
}

.form-input-flex {
  flex: 1;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  font-size: 0.9rem;
  background: var(--bg-input);
  color: var(--text-primary);
}

.form-input-flex:focus {
  outline: none;
  border-color: var(--component-settings-focus-border);
}

.protocol-select {
  padding: 0.6rem 0.5rem;
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  font-size: 0.9rem;
  background: var(--bg-input);
  color: var(--text-primary);
  cursor: pointer;
  min-width: 85px;
}

.protocol-select:focus {
  outline: none;
}

.form-hint {
  margin-top: 0.75rem;
  padding: 0.6rem;
  background-color: var(--panel-info-bg);
  border: 1px solid var(--panel-info-border);
  border-radius: 4px;
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.form-hint code {
  background-color: var(--panel-info-bg-hover);
  padding: 0.15rem 0.35rem;
  border-radius: 3px;
  font-family: var(--font-mono);
  color: var(--color-primary);
  border: 1px solid var(--panel-info-border-soft);
}

.form-error {
  margin-top: 0.75rem;
  padding: 0.6rem;
  background-color: var(--panel-error-bg);
  border: 1px solid var(--panel-error-border);
  border-radius: 4px;
  font-size: 0.85rem;
  color: var(--color-danger);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  padding-right: 1.25rem;
  padding-left: 1.25rem;
  border-top: 1px solid var(--border-light);
  background: var(--bg-card);
}

@media (max-height: 350px) {
  .dialog-body {
    padding: 1rem;
  }

  .form-group {
    margin-bottom: 0.75rem;
  }
}

/* FMO 页面预览弹框 */
.fmo-preview-dialog {
  background: var(--bg-card);
  border-radius: 12px;
  width: 420px;
  max-width: 92vw;
  height: calc(var(--vh, 1vh) * 75);
  max-height: calc(var(--vh, 1vh) * 85);
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 20px var(--shadow-modal);
  overflow: hidden;
}

.fmo-preview-toolbar {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.4rem 0.6rem;
  border-bottom: 1px solid var(--border-light);
  background: var(--bg-card);
}

.fmo-preview-toolbar-spacer {
  flex: 1;
}

.fmo-preview-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg-container);
}

.fmo-preview-iframe {
  flex: 1;
  width: 100%;
  border: none;
  background: var(--color-white);
}

@media (max-width: 760px) {
  .fmo-preview-dialog {
    width: 92vw;
    max-width: 92vw;
    height: calc(var(--vh, 1vh) * 75);
    max-height: calc(var(--vh, 1vh) * 85);
  }
}

/* 响应式文案：桌面端显示完整文案，移动端显示精简文案 */
.text-mobile {
  display: none;
}

/* 移动端优化 */
@media (max-width: 760px) {
  .text-desktop {
    display: none;
  }

  .text-mobile {
    display: inline;
  }

  .setting-item {
    gap: 0.4rem;
  }

  .setting-label {
    font-size: 0.9rem;
    flex-shrink: 0;
  }

  .setting-actions {
    gap: 0.3rem;
  }

  .btn-text-danger {
    padding: 0.3rem 0.4rem;
    font-size: 0.78rem;
  }

  .btn-add {
    padding: 0.3rem 0.5rem;
    font-size: 0.78rem;
  }

  .address-card {
    padding: 0.6rem 0.75rem;
  }

  .address-info {
    flex: 1;
    min-width: 0;
    margin-right: 0.25rem;
  }

  .address-url {
    font-size: 0.75rem;
  }

  .address-actions {
    margin-left: 0.25rem;
    gap: 0.15rem;
  }

  .btn-icon {
    padding: 0.3rem;
  }

  .btn-icon svg {
    width: 14px;
    height: 14px;
  }

  .address-name {
    font-size: 0.9rem;
  }

  .address-tag {
    height: 1.125rem;
    padding: 0 0.32rem;
    font-size: 0.7rem;
  }
}

/* ========== 多选同步开关样式 ========== */
.multi-select-toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-right: 0.5rem;
}

.toggle-label {
  font-size: 0.85rem;
  color: var(--text-secondary);
  white-space: nowrap;
}

.toggle-switch {
  position: relative;
  display: inline-block;
  width: 40px;
  height: 22px;
  cursor: pointer;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: var(--border-primary);
  border-radius: 22px;
  transition: all 0.3s;
}

.toggle-slider::before {
  content: '';
  position: absolute;
  height: 16px;
  width: 16px;
  left: 3px;
  bottom: 3px;
  background-color: var(--color-white);
  border-radius: 50%;
  transition: all 0.3s;
}

.toggle-switch input:checked + .toggle-slider {
  background-color: var(--component-settings-toggle-checked-bg);
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(18px);
}

/* ========== 地址卡片多选样式 ========== */
.address-checkbox-round {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  width: 28px;
  height: 28px;
}

.address-checkbox-round input[type='checkbox'] {
  display: none;
}

.checkbox-circle {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--text-tertiary);
  display: inline-block;
  transition: all 0.15s ease;
  position: relative;
}

.address-checkbox-round input[type='checkbox']:checked + .checkbox-circle {
  border-color: var(--component-settings-checkbox-checked-border);
  background: var(--color-transparent);
}

.address-checkbox-round input[type='checkbox']:checked + .checkbox-circle::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--component-settings-checkbox-checked-fill);
  transform: translate(-50%, -50%);
}

.address-card.selected {
  border-color: var(--component-settings-address-active-border);
  background: var(--component-settings-address-active-bg);
  box-shadow: 0 0 0 1px var(--component-settings-address-active-border);
}

.primary-badge {
  display: inline-block;
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 0.65rem;
  padding: 0.1rem 0.35rem;
  margin-left: 0.4rem;
  background: var(--component-settings-primary-badge-bg);
  color: var(--component-settings-primary-badge-text);
  border-radius: 3px;
  font-weight: 500;
  vertical-align: middle;
}

/* 服务器数字 ID 标签样式 - 与 user-uid 同款绿色 */
.server-id-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: 0.15rem 0.15rem;
  border-radius: 2px;
  font-size: 0.75rem;
  font-weight: 700;
  background: var(--component-settings-server-id-bg);
  color: var(--component-settings-server-id-text);
  line-height: 1;
  margin-right: 0.4rem;
  vertical-align: middle;
  min-width: 1.2rem;
  min-height: 1.2rem;
}

/* 移动端适配 */
@media (max-width: 760px) {
  .multi-select-toggle {
    gap: 0.3rem;
  }

  .toggle-label {
    font-size: 0.8rem;
  }

  .toggle-switch {
    width: 36px;
    height: 20px;
  }

  .toggle-slider::before {
    height: 14px;
    width: 14px;
    left: 3px;
    bottom: 3px;
  }

  .toggle-switch input:checked + .toggle-slider::before {
    transform: translateX(16px);
  }

  .primary-badge {
    font-size: 0.6rem;
    padding: 0.05rem 0.25rem;
  }
}
</style>

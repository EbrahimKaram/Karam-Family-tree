<template>
  <div class="auth-box">
    <template v-if="mode === 'local'">
      <span class="auth-pill local" title="No Supabase credentials — data stays in this browser">
        Local mode
      </span>
    </template>
    <template v-else-if="!user">
      <button class="btn-google" type="button" @click="signInWithGoogle">
        <span class="google-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" focusable="false">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.18 5.48-4.69 7.18l7.73 6c4.51-4.18 7-10.36 7-17.65z"/>
            <path fill="#FBBC05" d="M10.53 28.59A14.43 14.43 0 0 1 9.75 24c0-1.6.27-3.15.78-4.59l-7.97-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19z"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.98-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.25 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
        </span>
        <span>Sign in with Google</span>
      </button>
    </template>
    <template v-else>
      <div class="account-profile">
        <img
          v-if="avatarUrl && !avatarFailed"
          class="account-avatar"
          :src="avatarUrl"
          :alt="`${displayName}'s Google profile photo`"
          referrerpolicy="no-referrer"
          @error="avatarFailed = true"
        />
        <span v-else class="account-avatar account-initials" aria-hidden="true">
          {{ initials }}
        </span>
        <div class="account-details">
          <span class="account-name-row">
            <strong class="account-name">{{ displayName }}</strong>
            <span
              class="auth-pill"
              :class="role || 'viewer'"
              :title="roleTitle"
            >
              {{ roleLabel }}
            </span>
          </span>
          <span class="auth-email">{{ user.email }}</span>
        </div>
        <button class="btn-ghost sign-out" type="button" @click="signOut">Sign out</button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useAuth } from './useAuth'

const {
  user,
  role,
  mode,
  signInWithGoogle,
  signOut
} = useAuth()

const avatarFailed = ref(false)
const accountMetadata = computed(() => user.value?.user_metadata || {})
const displayName = computed(() =>
  accountMetadata.value.full_name ||
  accountMetadata.value.name ||
  user.value?.email?.split('@')[0] ||
  'Google account'
)
const avatarUrl = computed(() =>
  accountMetadata.value.avatar_url || accountMetadata.value.picture || ''
)
const initials = computed(() =>
  displayName.value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase())
    .join('') || 'G'
)

watch(avatarUrl, () => {
  avatarFailed.value = false
})

const roleLabel = computed(() =>
  role.value === 'admin' ? 'Admin' : role.value === 'editor' ? 'Editor' : 'Viewer'
)

const roleTitle = computed(() =>
  role.value === 'admin'
    ? 'You can edit the tree and admin-only fields'
    : role.value === 'editor'
      ? 'You can edit the tree'
      : 'Read-only — ask an editor for access'
)
</script>

<style scoped>
.auth-box {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.account-profile {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.account-avatar {
  width: 34px;
  height: 34px;
  flex: none;
  object-fit: cover;
  border-radius: 50%;
  border: 1px solid rgba(245, 165, 36, 0.6);
  box-shadow: 0 0 0 2px rgba(5, 8, 16, 0.8), 0 0 14px rgba(245, 165, 36, 0.18);
}
.account-initials {
  display: grid;
  place-items: center;
  color: var(--bg0);
  background: linear-gradient(145deg, var(--amber-soft), var(--amber));
  font-size: 12px;
  font-weight: 700;
}
.account-details {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}
.account-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.account-name {
  max-width: 130px;
  overflow: hidden;
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.auth-email {
  max-width: 170px;
  font-size: 11px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.auth-pill {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.6px;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 20px;
  border: 1px solid var(--line);
}
.auth-pill.editor {
  color: var(--amber);
  border-color: rgba(245, 165, 36, 0.5);
  background: rgba(245, 165, 36, 0.1);
}
.auth-pill.admin {
  color: #86efac;
  border-color: rgba(134, 239, 172, 0.5);
  background: rgba(134, 239, 172, 0.1);
}
.auth-pill.viewer {
  color: var(--ink2);
  background: var(--card);
}
.auth-pill.local {
  color: var(--ink2);
  border-style: dashed;
}
.btn-google {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: linear-gradient(180deg, rgba(31, 35, 48, 0.96), rgba(18, 21, 30, 0.96));
  border: 1px solid rgba(245, 165, 36, 0.55);
  color: var(--ink);
  padding: 7px 15px 7px 9px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18), 0 7px 22px rgba(0, 0, 0, 0.18);
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.google-mark {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
}
.google-mark svg {
  display: block;
  width: 18px;
  height: 18px;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
}
.btn-google:hover {
  background: linear-gradient(180deg, rgba(41, 39, 38, 0.98), rgba(24, 24, 29, 0.98));
  border-color: var(--amber);
  box-shadow: 0 0 0 1px rgba(245, 165, 36, 0.08), 0 8px 24px rgba(0, 0, 0, 0.28);
}
.btn-google:focus-visible {
  outline: 3px solid rgba(90, 169, 255, 0.55);
  outline-offset: 2px;
}
.btn-ghost {
  background: transparent;
  border: 1px solid var(--line);
  color: var(--ink2);
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}
.btn-ghost:hover {
  background: var(--card);
  color: var(--ink);
}
.sign-out {
  padding: 7px 10px;
  white-space: nowrap;
}

@media (max-width: 600px) {
  .account-profile {
    gap: 6px;
  }
  .account-avatar {
    width: 30px;
    height: 30px;
  }
  .account-name {
    max-width: 100px;
  }
  .auth-email,
  .auth-pill {
    display: none;
  }
  .sign-out {
    min-height: 32px;
    padding: 5px 7px;
    font-size: 10px;
  }
}
</style>

import { defineBase, defineRouter, group } from '@celados/argc'
import { toStandardJsonSchema } from '@valibot/to-json-schema'
import * as v from 'valibot'

import * as api from './api.ts'
import { clearKeychain, getTokens, peek, refresh } from './auth.ts'
import * as local from './local.ts'

const base = defineBase({ jsonSchema: toStandardJsonSchema })

const trackIds = v.pipe(
	v.array(v.pipe(v.string(), v.minLength(1))),
	v.minLength(1),
	v.description('Catalog song IDs from `am search`'),
)

export const router = defineRouter({
	search: base.command(
		{
			description: 'Search the Apple Music catalog',
			positional: ['term'],
			input: v.object({
				term: v.pipe(v.string(), v.minLength(1)),
				limit: v.optional(
					v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(25)),
					10,
				),
				storefront: v.optional(v.string()),
			}),
		},
		async ({ input }) => {
			const storefront = input.storefront ?? (await getTokens()).storefront
			const songs = await api.search(input.term, input.limit, storefront)
			return songs.length === 0
				? { results: [], $hints: 'No catalog matches' }
				: { results: songs }
		},
	),

	taste: base.command(
		{
			description:
				'Summarize local listening history — the signal the catalog API cannot provide',
			input: v.object({
				artists: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), 20),
				tracks: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), 25),
			}),
		},
		async ({ input }) => local.taste(input.artists, input.tracks),
	),

	play: base.command(
		{
			description: 'Play a library playlist in Music.app',
			positional: ['playlist'],
			input: v.object({ playlist: v.pipe(v.string(), v.minLength(1)) }),
		},
		async ({ input }) => {
			const { waitedMs } = await local.playPlaylist(input.playlist)
			return {
				playing: input.playlist,
				...(waitedMs > 1000 ? { syncWaitMs: waitedMs } : {}),
			}
		},
	),

	now: base.command(
		{
			description: 'Show what Music.app is playing',
			input: v.object({}),
		},
		async () => local.nowPlaying(),
	),

	control: base.command(
		{
			description: 'Control playback',
			positional: ['action'],
			input: v.object({
				action: v.picklist(['play', 'pause', 'next', 'previous']),
			}),
		},
		async ({ input }) => {
			await local.control(input.action)
			return { ok: input.action }
		},
	),

	playlist: group(
		{ description: 'Library playlists' },
		{
			list: base.command(
				{
					description: 'List library playlists',
					input: v.object({
						limit: v.optional(
							v.pipe(v.number(), v.integer(), v.minValue(1)),
							25,
						),
					}),
				},
				async ({ input }) => ({
					playlists: await api.listPlaylists(input.limit),
				}),
			),

			tracks: base.command(
				{
					description: "List a playlist's tracks",
					positional: ['id'],
					input: v.object({ id: v.pipe(v.string(), v.minLength(1)) }),
				},
				async ({ input }) => ({
					tracks: await api.playlistTracks(input.id),
				}),
			),

			create: base.command(
				{
					description: 'Create a playlist and seed it with catalog tracks',
					input: v.object({
						name: v.pipe(v.string(), v.minLength(1)),
						tracks: trackIds,
						description: v.optional(v.string()),
					}),
				},
				async ({ input }) => {
					const pl = await api.createPlaylist(
						input.name,
						input.tracks,
						input.description,
					)
					return {
						id: pl.id,
						name: pl.name,
						tracks: input.tracks.length,
						$hints: `Play it with: am play ${JSON.stringify(pl.name)}`,
					}
				},
			),

			add: base.command(
				{
					description: 'Add catalog tracks to an existing playlist',
					input: v.object({
						id: v.pipe(v.string(), v.minLength(1)),
						tracks: trackIds,
					}),
				},
				async ({ input }) => {
					await api.addTracks(input.id, input.tracks)
					return { added: input.tracks.length, playlist: input.id }
				},
			),
		},
	),

	auth: group(
		{ description: 'Apple Music credentials', visibility: 'fold' },
		{
			status: base.command(
				{
					description: 'Show credential status',
					input: v.object({}),
				},
				async () => {
					const tokens = await peek()
					if (!tokens) return { authenticated: false }
					return { authenticated: true, storefront: tokens.storefront }
				},
			),

			refresh: base.command(
				{
					description: 'Force-refresh credentials via Aside',
					input: v.object({}),
				},
				async () => {
					const tokens = await refresh()
					return { authenticated: true, storefront: tokens.storefront }
				},
			),

			logout: base.command(
				{
					description: 'Delete stored credentials',
					input: v.object({}),
				},
				async () => ({ cleared: await clearKeychain() }),
			),
		},
	),
})

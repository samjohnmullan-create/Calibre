export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      banner_ai_access: {
        Row: {
          model: string
          project_id: string
          reason: string
          status: number
        }
        Insert: {
          model: string
          project_id: string
          reason: string
          status: number
        }
        Update: {
          model?: string
          project_id?: string
          reason?: string
          status?: number
        }
        Relationships: [
          {
            foreignKeyName: "banner_ai_access_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_feedback: {
        Row: {
          created_at: string
          id: string
          message: string
          page_url: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          page_url?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          page_url?: string
          user_id?: string
        }
        Relationships: []
      }
      beta_members: {
        Row: {
          invite_code: string | null
          joined_at: string
          user_id: string
        }
        Insert: {
          invite_code?: string | null
          joined_at?: string
          user_id: string
        }
        Update: {
          invite_code?: string | null
          joined_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendars: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          months: Json
          name: string
          project_id: string
          updated_at: string
          weekdays: Json
          year_suffix: string | null
          realm_id: string | null
          year_format: string
          before_year_label: string | null
          year_zero_label: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          months?: Json
          name: string
          project_id: string
          updated_at?: string
          weekdays?: Json
          year_suffix?: string | null
          realm_id?: string | null
          year_format?: string
          before_year_label?: string | null
          year_zero_label?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          months?: Json
          name?: string
          project_id?: string
          updated_at?: string
          weekdays?: Json
          year_suffix?: string | null
          realm_id?: string | null
          year_format?: string
          before_year_label?: string | null
          year_zero_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendars_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_beats: {
        Row: {
          chapter_id: string
          created_at: string
          done: boolean
          id: string
          note: string
          project_id: string
          sort_order: number
          text: string
          updated_at: string
        }
        Insert: {
          chapter_id: string
          created_at?: string
          done?: boolean
          id?: string
          note?: string
          project_id: string
          sort_order?: number
          text: string
          updated_at?: string
        }
        Update: {
          chapter_id?: string
          created_at?: string
          done?: boolean
          id?: string
          note?: string
          project_id?: string
          sort_order?: number
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapter_beats_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_beats_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_cast: {
        Row: {
          chapter_id: string
          created_at: string
          id: string
          lore_entry_id: string
          project_id: string
          role: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          chapter_id: string
          created_at?: string
          id?: string
          lore_entry_id: string
          project_id: string
          role?: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          chapter_id?: string
          created_at?: string
          id?: string
          lore_entry_id?: string
          project_id?: string
          role?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapter_cast_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_cast_lore_entry_id_fkey"
            columns: ["lore_entry_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_cast_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      chapters: {
        Row: {
          journey_plan?: Json | null
          content: Json | null
          content_text: string
          created_at: string
          id: string
          location_id: string | null
          manuscript_id: string
          mentions: string[]
          pov_character_id: string | null
          project_id: string
          recap: string | null
          sort_order: number
          status: string
          summary: string | null
          title: string
          updated_at: string
          word_count: number
          year: number | null
          year_realm_id: string | null
        }
        Insert: {
          journey_plan?: Json | null
          content?: Json | null
          content_text?: string
          created_at?: string
          id?: string
          location_id?: string | null
          manuscript_id: string
          mentions?: string[]
          pov_character_id?: string | null
          project_id: string
          recap?: string | null
          sort_order?: number
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          word_count?: number
          year?: number | null
          year_realm_id?: string | null
        }
        Update: {
          journey_plan?: Json | null
          content?: Json | null
          content_text?: string
          created_at?: string
          id?: string
          location_id?: string | null
          manuscript_id?: string
          mentions?: string[]
          pov_character_id?: string | null
          project_id?: string
          recap?: string | null
          sort_order?: number
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          word_count?: number
          year?: number | null
          year_realm_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chapters_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapters_manuscript_id_fkey"
            columns: ["manuscript_id"]
            isOneToOne: false
            referencedRelation: "manuscripts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapters_pov_character_id_fkey"
            columns: ["pov_character_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapters_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      chronology_anchors: {
        Row: {
          project_id: string
          left_realm_id: string
          right_realm_id: string
          left_year: number
          right_year: number
          right_years_per_left_year: number
        }
        Insert: {
          project_id: string
          left_realm_id: string
          right_realm_id: string
          left_year: number
          right_year: number
          right_years_per_left_year: number
        }
        Update: {
          project_id?: string
          left_realm_id?: string
          right_realm_id?: string
          left_year?: number
          right_year?: number
          right_years_per_left_year?: number
        }
        Relationships: []
      }
      chronology_shared_events: {
        Row: {
          project_id: string
          entry_id: string
          realm_id: string
        }
        Insert: {
          project_id: string
          entry_id: string
          realm_id: string
        }
        Update: {
          project_id?: string
          entry_id?: string
          realm_id?: string
        }
        Relationships: []
      }
      coin_ledger: {
        Row: {
          action: string | null
          created_at: string
          delta: number
          id: string
          kind: string
          ref: string | null
          refunded: boolean
          user_id: string
        }
        Insert: {
          action?: string | null
          created_at?: string
          delta: number
          id?: string
          kind: string
          ref?: string | null
          refunded?: boolean
          user_id: string
        }
        Update: {
          action?: string | null
          created_at?: string
          delta?: number
          id?: string
          kind?: string
          ref?: string | null
          refunded?: boolean
          user_id?: string
        }
        Relationships: []
      }
      coin_prices: {
        Row: {
          action: string
          coins: number
          label: string
        }
        Insert: {
          action: string
          coins: number
          label: string
        }
        Update: {
          action?: string
          coins?: number
          label?: string
        }
        Relationships: []
      }
      coin_wallets: {
        Row: {
          balance: number
          plan_balance: number
          plan_granted_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          plan_balance?: number
          plan_granted_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          plan_balance?: number
          plan_granted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      entity_relationships: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          project_id: string
          rel_type: string
          source_id: string
          target_id: string
          valid_from: number | null
          valid_to: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          project_id: string
          rel_type: string
          source_id: string
          target_id: string
          valid_from?: number | null
          valid_to?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          project_id?: string
          rel_type?: string
          source_id?: string
          target_id?: string
          valid_from?: number | null
          valid_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "entity_relationships_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entity_relationships_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entity_relationships_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      eras: {
        Row: {
          calendar_id: string | null
          color: string
          created_at: string
          description: string | null
          end_year: number | null
          id: string
          name: string
          project_id: string
          start_year: number
        }
        Insert: {
          calendar_id?: string | null
          color?: string
          created_at?: string
          description?: string | null
          end_year?: number | null
          id?: string
          name: string
          project_id: string
          start_year: number
        }
        Update: {
          calendar_id?: string | null
          color?: string
          created_at?: string
          description?: string | null
          end_year?: number | null
          id?: string
          name?: string
          project_id?: string
          start_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "eras_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: false
            referencedRelation: "calendars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eras_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_members: {
        Row: {
          claimed_at: string
          founder_number: number
          user_id: string
        }
        Insert: {
          claimed_at?: string
          founder_number: number
          user_id: string
        }
        Update: {
          claimed_at?: string
          founder_number?: number
          user_id?: string
        }
        Relationships: []
      }
      invite_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          note: string
          revoked: boolean
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          note?: string
          revoked?: boolean
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          note?: string
          revoked?: boolean
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      lore_entries: {
        Row: {
          body: Json | null
          body_text: string | null
          cover_path: string | null
          created_at: string
          created_by: string | null
          end_year: number | null
          id: string
          is_favorite: boolean
          is_secret: boolean
          mentions: string[]
          name: string
          project_id: string
          properties: Json
          realm_id: string | null
          search: unknown
          start_year: number | null
          summary: string | null
          tags: string[]
          type: string
          updated_at: string
        }
        Insert: {
          body?: Json | null
          body_text?: string | null
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          end_year?: number | null
          id?: string
          is_favorite?: boolean
          is_secret?: boolean
          mentions?: string[]
          name: string
          project_id: string
          properties?: Json
          realm_id?: string | null
          search?: unknown
          start_year?: number | null
          summary?: string | null
          tags?: string[]
          type?: string
          updated_at?: string
        }
        Update: {
          body?: Json | null
          body_text?: string | null
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          end_year?: number | null
          id?: string
          is_favorite?: boolean
          is_secret?: boolean
          mentions?: string[]
          name?: string
          project_id?: string
          properties?: Json
          realm_id?: string | null
          search?: unknown
          start_year?: number | null
          summary?: string | null
          tags?: string[]
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lore_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lore_entries_realm_id_fkey"
            columns: ["realm_id"]
            isOneToOne: false
            referencedRelation: "realms"
            referencedColumns: ["id"]
          },
        ]
      }
      lore_gallery_images: {
        Row: {
          caption: string
          created_at: string
          id: string
          lore_entry_id: string
          project_id: string
          storage_path: string
        }
        Insert: {
          caption?: string
          created_at?: string
          id?: string
          lore_entry_id: string
          project_id: string
          storage_path: string
        }
        Update: {
          caption?: string
          created_at?: string
          id?: string
          lore_entry_id?: string
          project_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "lore_gallery_images_lore_entry_id_fkey"
            columns: ["lore_entry_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lore_gallery_images_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      lore_types: {
        Row: {
          category: string
          created_at: string
          fields: string[]
          id: string
          key: string
          label: string
          project_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          fields?: string[]
          id?: string
          key: string
          label: string
          project_id: string
        }
        Update: {
          category?: string
          created_at?: string
          fields?: string[]
          id?: string
          key?: string
          label?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lore_types_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      manuscripts: {
        Row: {
          created_at: string
          id: string
          project_id: string
          sort_order: number
          status: string
          synopsis: string | null
          target_word_count: number | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          sort_order?: number
          status?: string
          synopsis?: string | null
          target_word_count?: number | null
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          sort_order?: number
          status?: string
          synopsis?: string | null
          target_word_count?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manuscripts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      map_anchors: {
        Row: {
          child_x: number
          child_y: number
          created_at: string
          id: string
          label: string | null
          map_id: string
          parent_x: number
          parent_y: number
          project_id: string
        }
        Insert: {
          child_x: number
          child_y: number
          created_at?: string
          id?: string
          label?: string | null
          map_id: string
          parent_x: number
          parent_y: number
          project_id: string
        }
        Update: {
          child_x?: number
          child_y?: number
          created_at?: string
          id?: string
          label?: string | null
          map_id?: string
          parent_x?: number
          parent_y?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "map_anchors_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_anchors_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      map_assets: {
        Row: {
          created_at: string
          height: number | null
          id: string
          map_id: string
          mime: string | null
          project_id: string
          size_bytes: number | null
          storage_path: string
          version: number
          width: number | null
        }
        Insert: {
          created_at?: string
          height?: number | null
          id?: string
          map_id: string
          mime?: string | null
          project_id: string
          size_bytes?: number | null
          storage_path: string
          version?: number
          width?: number | null
        }
        Update: {
          created_at?: string
          height?: number | null
          id?: string
          map_id?: string
          mime?: string | null
          project_id?: string
          size_bytes?: number | null
          storage_path?: string
          version?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "map_assets_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      map_features: {
        Row: {
          created_at: string
          geometry: Json
          id: string
          is_secret: boolean
          kind: string
          label: string | null
          layer_id: string | null
          lore_entry_id: string | null
          map_id: string
          note: string | null
          project_id: string
          sort: number
          style: Json
          updated_at: string
          valid_from: number | null
          valid_to: number | null
        }
        Insert: {
          created_at?: string
          geometry: Json
          id?: string
          is_secret?: boolean
          kind: string
          label?: string | null
          layer_id?: string | null
          lore_entry_id?: string | null
          map_id: string
          note?: string | null
          project_id: string
          sort?: number
          style?: Json
          updated_at?: string
          valid_from?: number | null
          valid_to?: number | null
        }
        Update: {
          created_at?: string
          geometry?: Json
          id?: string
          is_secret?: boolean
          kind?: string
          label?: string | null
          layer_id?: string | null
          lore_entry_id?: string | null
          map_id?: string
          note?: string | null
          project_id?: string
          sort?: number
          style?: Json
          updated_at?: string
          valid_from?: number | null
          valid_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "map_features_layer_id_fkey"
            columns: ["layer_id"]
            isOneToOne: false
            referencedRelation: "overlay_layers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_features_lore_entry_id_fkey"
            columns: ["lore_entry_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_features_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_features_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      map_generations: {
        Row: {
          brief: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          map_id: string | null
          project_id: string
          settlement_plan: Json | null
          style_ref: string | null
          style_version: number | null
        }
        Insert: {
          brief?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          map_id?: string | null
          project_id: string
          settlement_plan?: Json | null
          style_ref?: string | null
          style_version?: number | null
        }
        Update: {
          brief?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          map_id?: string | null
          project_id?: string
          settlement_plan?: Json | null
          style_ref?: string | null
          style_version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "map_generations_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_generations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      map_styles: {
        Row: {
          created_at: string
          id: string
          name: string
          project_id: string
          rules: Json
          source_map_id: string | null
          updated_at: string
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          project_id: string
          rules: Json
          source_map_id?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          rules?: Json
          source_map_id?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_styles_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_styles_source_map_id_fkey"
            columns: ["source_map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
        ]
      }
      maps: {
        Row: {
          visual_artwork?: Json | null
          calibration_error: number | null
          calibration_status: string
          coverage: Json | null
          created_at: string
          description: string | null
          generated: boolean
          height: number | null
          id: string
          image_path: string | null
          lore_entry_id: string | null
          name: string
          parent_map_id: string | null
          project_id: string
          realm_id: string | null
          scale: string
          span_km: number | null
          style_ref: string | null
          transform: Json | null
          updated_at: string
          width: number | null
        }
        Insert: {
          visual_artwork?: Json | null
          calibration_error?: number | null
          calibration_status?: string
          coverage?: Json | null
          created_at?: string
          description?: string | null
          generated?: boolean
          height?: number | null
          id?: string
          image_path?: string | null
          lore_entry_id?: string | null
          name: string
          parent_map_id?: string | null
          project_id: string
          realm_id?: string | null
          scale?: string
          span_km?: number | null
          style_ref?: string | null
          transform?: Json | null
          updated_at?: string
          width?: number | null
        }
        Update: {
          visual_artwork?: Json | null
          calibration_error?: number | null
          calibration_status?: string
          coverage?: Json | null
          created_at?: string
          description?: string | null
          generated?: boolean
          height?: number | null
          id?: string
          image_path?: string | null
          lore_entry_id?: string | null
          name?: string
          parent_map_id?: string | null
          project_id?: string
          realm_id?: string | null
          scale?: string
          span_km?: number | null
          style_ref?: string | null
          transform?: Json | null
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "maps_lore_entry_id_fkey"
            columns: ["lore_entry_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maps_parent_map_id_fkey"
            columns: ["parent_map_id"]
            isOneToOne: false
            referencedRelation: "maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maps_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maps_realm_id_fkey"
            columns: ["realm_id"]
            isOneToOne: false
            referencedRelation: "realms"
            referencedColumns: ["id"]
          },
        ]
      }
      overlay_layers: {
        Row: {
          category: string
          color: string
          created_at: string
          id: string
          locked: boolean
          name: string
          opacity: number
          project_id: string
          sort: number
          visible: boolean
        }
        Insert: {
          category?: string
          color?: string
          created_at?: string
          id?: string
          locked?: boolean
          name: string
          opacity?: number
          project_id: string
          sort?: number
          visible?: boolean
        }
        Update: {
          category?: string
          color?: string
          created_at?: string
          id?: string
          locked?: boolean
          name?: string
          opacity?: number
          project_id?: string
          sort?: number
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "overlay_layers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          theme: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          theme?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          theme?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          code: string
          created_at: string
          created_by: string
          expires_at: string
          project_id: string
          revoked: boolean
          role: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          project_id: string
          revoked?: boolean
          role?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          project_id?: string
          revoked?: boolean
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          created_at: string
          project_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          project_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          template: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string
          template?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string
          template?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          bucket: string
          count: number
          user_id: string
          window_start: string
        }
        Insert: {
          bucket: string
          count?: number
          user_id: string
          window_start: string
        }
        Update: {
          bucket?: string
          count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      realms: {
        Row: {
          coordinate_system: string
          created_at: string
          description: string | null
          id: string
          kind: string
          name: string
          parent_realm_id: string | null
          project_id: string
          updated_at: string
        }
        Insert: {
          coordinate_system?: string
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          name: string
          parent_realm_id?: string | null
          project_id: string
          updated_at?: string
        }
        Update: {
          coordinate_system?: string
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          name?: string
          parent_realm_id?: string | null
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "realms_parent_realm_id_fkey"
            columns: ["parent_realm_id"]
            isOneToOne: false
            referencedRelation: "realms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "realms_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      revisions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          lore_entry_id: string
          project_id: string
          snapshot: Json
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          lore_entry_id: string
          project_id: string
          snapshot: Json
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          lore_entry_id?: string
          project_id?: string
          snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "revisions_lore_entry_id_fkey"
            columns: ["lore_entry_id"]
            isOneToOne: false
            referencedRelation: "lore_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revisions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          config: Json
          created_at: string
          id: string
          name: string
          project_id: string
        }
        Insert: {
          config?: Json
          created_at?: string
          id?: string
          name: string
          project_id: string
        }
        Update: {
          config?: Json
          created_at?: string
          id?: string
          name?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      story_ai_access: {
        Row: {
          model: string
          project_id: string
          reason: string
          status: number
        }
        Insert: {
          model: string
          project_id: string
          reason: string
          status: number
        }
        Update: {
          model?: string
          project_id?: string
          reason?: string
          status?: number
        }
        Relationships: [
          {
            foreignKeyName: "story_ai_access_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      story_coin_holds: {
        Row: {
          actual: number | null
          chapter_id: string
          created_at: string
          exempt: boolean
          id: string
          input_tokens: number
          ledger_id: string | null
          maximum: number
          mode: string
          output_text: string
          output_tokens: number
          plan_granted_at: string | null
          project_id: string
          spent_plan: number
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          actual?: number | null
          chapter_id: string
          created_at?: string
          exempt?: boolean
          id?: string
          input_tokens?: number
          ledger_id?: string | null
          maximum: number
          mode: string
          output_text?: string
          output_tokens?: number
          plan_granted_at?: string | null
          project_id: string
          spent_plan?: number
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actual?: number | null
          chapter_id?: string
          created_at?: string
          exempt?: boolean
          id?: string
          input_tokens?: number
          ledger_id?: string | null
          maximum?: number
          mode?: string
          output_text?: string
          output_tokens?: number
          plan_granted_at?: string | null
          project_id?: string
          spent_plan?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_coin_holds_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_coin_holds_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "coin_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_coin_holds_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_coin_holds_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_ideas: {
        Row: {
          chapter_id: string | null
          created_at: string
          id: string
          manuscript_id: string
          project_id: string
          sort_order: number
          text: string
          updated_at: string
          used: boolean
        }
        Insert: {
          chapter_id?: string | null
          created_at?: string
          id?: string
          manuscript_id: string
          project_id: string
          sort_order?: number
          text: string
          updated_at?: string
          used?: boolean
        }
        Update: {
          chapter_id?: string | null
          created_at?: string
          id?: string
          manuscript_id?: string
          project_id?: string
          sort_order?: number
          text?: string
          updated_at?: string
          used?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "story_ideas_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_ideas_manuscript_id_fkey"
            columns: ["manuscript_id"]
            isOneToOne: false
            referencedRelation: "manuscripts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_ideas_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      unlimited_coin_accounts: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unlimited_coin_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_project_invite: { Args: { _code: string }; Returns: string }
      admin_create_invites: {
        Args: { _count: number; _note: string }
        Returns: string[]
      }
      admin_grant_coins: {
        Args: { _amount: number; _email: string }
        Returns: number
      }
      admin_revoke_invite: { Args: { _code: string }; Returns: undefined }
      can_edit_project: { Args: { _project: string }; Returns: boolean }
      can_read_project_artwork: { Args: { _name: string }; Returns: boolean }
      check_rate_limit: {
        Args: {
          _bucket: string
          _limit: number
          _user: string
          _window_seconds: number
        }
        Returns: boolean
      }
      claim_founding_membership: { Args: never; Returns: Json }
      claim_welcome: { Args: never; Returns: undefined }
      create_project_invite: {
        Args: { _project: string; _role: string }
        Returns: string
      }
      credit_coins: {
        Args: { _amount: number; _kind: string; _ref: string; _user: string }
        Returns: number
      }
      founding_status: { Args: never; Returns: Json }
      grant_plan_coins: { Args: { _env: string }; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_unlimited_coins: { Args: never; Returns: boolean }
      hold_story_coins: {
        Args: {
          _chapter: string
          _maximum: number
          _mode: string
          _project: string
          _user: string
        }
        Returns: string
      }
      is_project_member: { Args: { _project: string }; Returns: boolean }
      list_coin_prices: {
        Args: never
        Returns: {
          action: string
          coins: number
          label: string
        }[]
      }
      list_project_members: {
        Args: { _project: string }
        Returns: {
          display_name: string
          email: string
          joined_at: string
          role: string
          user_id: string
        }[]
      }
      owner_tier: { Args: { _env?: string; _user: string }; Returns: number }
      paid_tier: { Args: { _env: string; _user: string }; Returns: number }
      preview_project_invite: {
        Args: { _code: string }
        Returns: {
          project_id: string
          project_name: string
          role: string
          valid: boolean
        }[]
      }
      redeem_invite: { Args: { _code: string }; Returns: string }
      refund_coins: { Args: { _ledger: string }; Returns: undefined }
      remove_project_member: {
        Args: { _project: string; _user: string }
        Returns: undefined
      }
      revoke_project_invite: { Args: { _code: string }; Returns: undefined }
      set_project_member_role: {
        Args: { _project: string; _role: string; _user: string }
        Returns: undefined
      }
      settle_story_coins: {
        Args: { _actual: number; _hold: string }
        Returns: number
      }
      spend_coins: {
        Args: { _action: string; _ref: string; _user: string }
        Returns: string
      }
      user_tier: { Args: { _env?: string; _user: string }; Returns: number }
      world_overview_counts: {
        Args: { project_ids: string[] }
        Returns: {
          chapter_count: number
          lore_count: number
          project_id: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const

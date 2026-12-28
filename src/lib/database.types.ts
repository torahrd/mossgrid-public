export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  private: {
    Tables: {
      account_deletion_reauth: {
        Row: {
          code_challenge: string
          expires_at: string
          nonce_hash: string
          user_id: string
        }
        Insert: {
          code_challenge: string
          expires_at?: string
          nonce_hash: string
          user_id: string
        }
        Update: {
          code_challenge?: string
          expires_at?: string
          nonce_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      contact_held_messages: {
        Row: {
          attempts: number
          body: string
          created_at: string
          id: string
          last_attempt_at: string | null
          profile_id: string
          reason: string
          sender_email: string
          sender_name: string
          subject: string
        }
        Insert: {
          attempts?: number
          body: string
          created_at?: string
          id?: string
          last_attempt_at?: string | null
          profile_id: string
          reason: string
          sender_email: string
          sender_name: string
          subject: string
        }
        Update: {
          attempts?: number
          body?: string
          created_at?: string
          id?: string
          last_attempt_at?: string | null
          profile_id?: string
          reason?: string
          sender_email?: string
          sender_name?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_held_messages_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_send_counts: {
        Row: {
          day: string
          held: number
          n: number
          profile_id: string | null
        }
        Insert: {
          day: string
          held?: number
          n?: number
          profile_id?: string | null
        }
        Update: {
          day?: string
          held?: number
          n?: number
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_send_counts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      deletion_requests: {
        Row: {
          confirmation_code: string
          deleted_asid: string | null
          outcome: string
          requested_at: string
        }
        Insert: {
          confirmation_code: string
          deleted_asid?: string | null
          outcome: string
          requested_at?: string
        }
        Update: {
          confirmation_code?: string
          deleted_asid?: string | null
          outcome?: string
          requested_at?: string
        }
        Relationships: []
      }
      instagram_authorizations: {
        Row: {
          authorized_at: string
          profile_id: string
        }
        Insert: {
          authorized_at: string
          profile_id: string
        }
        Update: {
          authorized_at?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_authorizations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_token_refresh_jobs: {
        Row: {
          fired_at: string
          profile_id: string
          request_id: number
        }
        Insert: {
          fired_at?: string
          profile_id: string
          request_id: number
        }
        Update: {
          fired_at?: string
          profile_id?: string
          request_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "instagram_token_refresh_jobs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "instagram_tokens"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      instagram_tokens: {
        Row: {
          created_at: string
          expires_at: string
          profile_id: string
          token_id: string
          token_type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          profile_id: string
          token_id: string
          token_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          profile_id?: string
          token_id?: string
          token_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_tokens_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_event_counts: {
        Row: {
          day: string
          kind: string
          n: number
        }
        Insert: {
          day: string
          kind: string
          n?: number
        }
        Update: {
          day?: string
          kind?: string
          n?: number
        }
        Relationships: []
      }
      pending_management_actions: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          purpose: string
          target_email: string | null
          user_id: string
        }
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          target_email?: string | null
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          target_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profile_biography: {
        Row: {
          content: string
          created_at: string
          id: string
          profile_id: string
          year: number | null
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          profile_id: string
          year?: number | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          profile_id?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_biography_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_contacts: {
        Row: {
          contact_email: string | null
          created_at: string
          delivery_blocked_at: string | null
          delivery_event_at: string | null
          profile_id: string
          updated_at: string
        }
        Insert: {
          contact_email?: string | null
          created_at?: string
          delivery_blocked_at?: string | null
          delivery_event_at?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          delivery_blocked_at?: string | null
          delivery_event_at?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_contacts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_links: {
        Row: {
          created_at: string
          display_order: number
          id: string
          label: string
          profile_id: string
          url: string
        }
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          label: string
          profile_id: string
          url: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          label?: string
          profile_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_state: Database["private"]["Enums"]["account_state"]
          bio: string | null
          created_at: string
          deauthorized_at: string | null
          display_name: string | null
          display_name_en: string | null
          headline: string | null
          id: string
          instagram_user_id: string
          is_contact_form_enabled: boolean
          location: string | null
          restore_notice_dismissed_backup_at: string | null
          restored_backup_at: string | null
          updated_at: string
          url_slug: string | null
        }
        Insert: {
          account_state?: Database["private"]["Enums"]["account_state"]
          bio?: string | null
          created_at?: string
          deauthorized_at?: string | null
          display_name?: string | null
          display_name_en?: string | null
          headline?: string | null
          id: string
          instagram_user_id: string
          is_contact_form_enabled?: boolean
          location?: string | null
          restore_notice_dismissed_backup_at?: string | null
          restored_backup_at?: string | null
          updated_at?: string
          url_slug?: string | null
        }
        Update: {
          account_state?: Database["private"]["Enums"]["account_state"]
          bio?: string | null
          created_at?: string
          deauthorized_at?: string | null
          display_name?: string | null
          display_name_en?: string | null
          headline?: string | null
          id?: string
          instagram_user_id?: string
          is_contact_form_enabled?: boolean
          location?: string | null
          restore_notice_dismissed_backup_at?: string | null
          restored_backup_at?: string | null
          updated_at?: string
          url_slug?: string | null
        }
        Relationships: []
      }
      reserved_slugs: {
        Row: {
          created_at: string
          reserved_until: string
          slug: string
        }
        Insert: {
          created_at?: string
          reserved_until: string
          slug: string
        }
        Update: {
          created_at?: string
          reserved_until?: string
          slug?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      api_gate_key: { Args: never; Returns: string }
      apply_resend_delivery_event: {
        Args: { p_blocked: boolean; p_emails: string[]; p_event_at: string }
        Returns: string
      }
      claim_held_contact_message: {
        Args: { p_artist_max: number; p_month_max: number; p_total_max: number }
        Returns: Json
      }
      cleanup_expired_contact_held_messages: { Args: never; Returns: undefined }
      cleanup_expired_deletion_requests: { Args: never; Returns: undefined }
      cleanup_expired_pending_actions: { Args: never; Returns: undefined }
      cleanup_expired_reserved_slugs: { Args: never; Returns: undefined }
      collect_instagram_token_refreshes: { Args: never; Returns: undefined }
      complete_held_contact_message: {
        Args: { p_id: string }
        Returns: undefined
      }
      contact_hold_snapshot: { Args: never; Returns: Json }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      deauthorize_unless_reauthorized: {
        Args: { p_issued_at: number; p_profile_id: string }
        Returns: string
      }
      delete_instagram_token: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      drop_instagram_token: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      expire_instagram_tokens: { Args: never; Returns: undefined }
      hold_contact_message: {
        Args: {
          p_body: string
          p_email: string
          p_name: string
          p_profile_id: string
          p_reason: string
          p_subject: string
        }
        Returns: undefined
      }
      is_uncommitted_user: { Args: { p_user_id: string }; Returns: boolean }
      mark_profiles_restored: {
        Args: { p_backup_at: string }
        Returns: undefined
      }
      ops_health_snapshot: { Args: never; Returns: Json }
      purge_deauthorized_profiles: { Args: never; Returns: undefined }
      read_instagram_token: { Args: { p_profile_id: string }; Returns: string }
      record_ops_event: { Args: { p_kind: string }; Returns: undefined }
      refresh_instagram_tokens: { Args: never; Returns: undefined }
      release_held_contact_claim: { Args: { p_id: string }; Returns: undefined }
      reserve_contact_send: {
        Args: {
          p_artist_max: number
          p_month_max: number
          p_profile_id: string
          p_total_max: number
        }
        Returns: string
      }
      save_about_edit: {
        Args: { p_biography: Json; p_links: Json; p_statement: string }
        Returns: undefined
      }
      save_about_page: {
        Args: {
          p_biography: Json
          p_display_name: string
          p_display_name_en: string
          p_links: Json
          p_statement: string
        }
        Returns: undefined
      }
      set_instagram_token: {
        Args: {
          p_expires_at: string
          p_profile_id: string
          p_token: string
          p_token_type: string
        }
        Returns: undefined
      }
      set_instagram_token_on_login: {
        Args: {
          p_expires_at: string
          p_profile_id: string
          p_token: string
          p_token_type: string
        }
        Returns: undefined
      }
      tokens_due_for_refresh: {
        Args: never
        Returns: {
          profile_id: string
        }[]
      }
    }
    Enums: {
      account_state:
        | "registering"
        | "active"
        | "reauth_required"
        | "deauthorized"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      profile_biography_public: {
        Row: {
          category: string | null
          content: string | null
          url_slug: string | null
          year: number | null
        }
        Relationships: []
      }
      profile_links_public: {
        Row: {
          display_order: number | null
          label: string | null
          url: string | null
          url_slug: string | null
        }
        Relationships: []
      }
      profiles_public: {
        Row: {
          bio: string | null
          display_name: string | null
          display_name_en: string | null
          headline: string | null
          is_contact_form_enabled: boolean | null
          location: string | null
          url_slug: string | null
        }
        Insert: {
          bio?: string | null
          display_name?: string | null
          display_name_en?: string | null
          headline?: string | null
          is_contact_form_enabled?: boolean | null
          location?: string | null
          url_slug?: string | null
        }
        Update: {
          bio?: string | null
          display_name?: string | null
          display_name_en?: string | null
          headline?: string | null
          is_contact_form_enabled?: boolean | null
          location?: string | null
          url_slug?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      check_api_gate: { Args: never; Returns: undefined }
      is_slug_available: { Args: { p_slug: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  private: {
    Enums: {
      account_state: [
        "registering",
        "active",
        "reauth_required",
        "deauthorized",
      ],
    },
  },
  public: {
    Enums: {},
  },
} as const


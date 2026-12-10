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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      artists: {
        Row: {
          address: string
          alias: string
          created_at: string
          handle: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          alias: string
          created_at?: string
          handle?: string | null
        }
        Update: {
          address?: string
          alias?: string
          created_at?: string
          handle?: string | null
        }
        Relationships: []
      }
      evidence_files: {
        Row: {
          byte_size: number
          created_at: string
          height: number | null
          id: string
          kind: Database["public"]["Enums"]["evidence_kind"]
          milestone_index: number | null
          mime_type: string
          sha256: string
          storage_path: string
          width: number | null
          work_id: string
        }
        ComputedFields: never
        Insert: {
          byte_size: number
          created_at?: string
          height?: number | null
          id?: string
          kind: Database["public"]["Enums"]["evidence_kind"]
          milestone_index?: number | null
          mime_type: string
          sha256: string
          storage_path: string
          width?: number | null
          work_id: string
        }
        Update: {
          byte_size?: number
          created_at?: string
          height?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["evidence_kind"]
          milestone_index?: number | null
          mime_type?: string
          sha256?: string
          storage_path?: string
          width?: number | null
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evidence_files_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: Database["public"]["Enums"]["moderation_action"]
          created_at: string
          id: string
          moderator_address: string
          note: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["moderation_action"]
          created_at?: string
          id?: string
          moderator_address: string
          note: string
          work_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["moderation_action"]
          created_at?: string
          id?: string
          moderator_address?: string
          note?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          contact_email: string | null
          created_at: string
          details: string | null
          evidence_url: string | null
          id: string
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_hash: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          created_at?: string
          details?: string | null
          evidence_url?: string | null
          id?: string
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_hash: string
          work_id: string
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          details?: string | null
          evidence_url?: string | null
          id?: string
          reason?: Database["public"]["Enums"]["report_reason"]
          reporter_hash?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      timelapse_markers: {
        Row: {
          at_seconds: number
          created_at: string
          id: string
          milestone_index: number | null
          work_id: string
        }
        ComputedFields: never
        Insert: {
          at_seconds: number
          created_at?: string
          id?: string
          milestone_index?: number | null
          work_id: string
        }
        Update: {
          at_seconds?: number
          created_at?: string
          id?: string
          milestone_index?: number | null
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "timelapse_markers_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_tickets: {
        Row: {
          created_at: string
          storage_path: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          storage_path: string
          work_id: string
        }
        Update: {
          created_at?: string
          storage_path?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "upload_tickets_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      works: {
        Row: {
          artist_address: string
          created_at: string
          id: string
          medium: string
          moderation_state: Database["public"]["Enums"]["moderation_state"]
          slug: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          artist_address: string
          created_at?: string
          id?: string
          medium?: string
          moderation_state?: Database["public"]["Enums"]["moderation_state"]
          slug: string
          title?: string | null
        }
        Update: {
          artist_address?: string
          created_at?: string
          id?: string
          medium?: string
          moderation_state?: Database["public"]["Enums"]["moderation_state"]
          slug?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "works_artist_address_fkey"
            columns: ["artist_address"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["address"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      evidence_orphans: {
        Args: { older_than?: string }
        Returns: {
          created_at: string
          name: string
        }[]
      }
      evidence_orphans_under: {
        Args: { older_than?: string; prefix: string }
        Returns: {
          created_at: string
          name: string
        }[]
      }
      open_upload_tickets: {
        Args: { within?: string; work: string }
        Returns: number
      }
      replace_timelapse_markers: {
        Args: { p_markers: Json; p_work_id: string }
        Returns: {
          at_seconds: number
          created_at: string
          id: string
          milestone_index: number | null
          work_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "timelapse_markers"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      evidence_kind:
        | "milestone_capture"
        | "final_export"
        | "clean_export"
        | "timelapse"
      moderation_action:
        | "dismiss"
        | "under_review"
        | "revoke_seal"
        | "hide"
        | "restore"
      moderation_state: "none" | "under_review" | "revoked" | "hidden"
      report_reason:
        | "fabricated_process"
        | "ai_generated"
        | "copy_or_plagiarism"
        | "impersonation"
        | "inappropriate_or_illegal"
        | "other"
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
      evidence_kind: [
        "milestone_capture",
        "final_export",
        "clean_export",
        "timelapse",
      ],
      moderation_action: [
        "dismiss",
        "under_review",
        "revoke_seal",
        "hide",
        "restore",
      ],
      moderation_state: ["none", "under_review", "revoked", "hidden"],
      report_reason: [
        "fabricated_process",
        "ai_generated",
        "copy_or_plagiarism",
        "impersonation",
        "inappropriate_or_illegal",
        "other",
      ],
    },
  },
} as const

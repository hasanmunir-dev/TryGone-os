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
      access_requests: {
        Row: {
          contact_name: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          email: string
          id: string
          message: string | null
          organization_id: string | null
          organization_name: string
          phone: string | null
          status: string
          team_size: string | null
          website: string | null
        }
        Insert: {
          contact_name: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          email: string
          id?: string
          message?: string | null
          organization_id?: string | null
          organization_name: string
          phone?: string | null
          status?: string
          team_size?: string | null
          website?: string | null
        }
        Update: {
          contact_name?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          email?: string
          id?: string
          message?: string | null
          organization_id?: string | null
          organization_name?: string
          phone?: string | null
          status?: string
          team_size?: string | null
          website?: string | null
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          allowed_origins: string[]
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          key_hash: string
          kind: string
          last_used_at: string | null
          name: string
          organization_id: string
          prefix: string
          revoked_at: string | null
        }
        Insert: {
          allowed_origins?: string[]
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash: string
          kind: string
          last_used_at?: string | null
          name: string
          organization_id: string
          prefix: string
          revoked_at?: string | null
        }
        Update: {
          allowed_origins?: string[]
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash?: string
          kind?: string
          last_used_at?: string | null
          name?: string
          organization_id?: string
          prefix?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      app_errors: {
        Row: {
          created_at: string
          digest: string | null
          id: number
          message: string
          method: string | null
          path: string | null
          stack: string | null
        }
        Insert: {
          created_at?: string
          digest?: string | null
          id?: never
          message: string
          method?: string | null
          path?: string | null
          stack?: string | null
        }
        Update: {
          created_at?: string
          digest?: string | null
          id?: never
          message?: string
          method?: string | null
          path?: string | null
          stack?: string | null
        }
        Relationships: []
      }
      applications: {
        Row: {
          answers: Json
          applicant_user_id: string | null
          batch_id: string | null
          created_at: string
          decision_note: string | null
          email: string
          full_name: string
          id: string
          invitation_id: string | null
          organization_id: string
          phone: string | null
          program_id: string | null
          resume_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          score: number | null
          source: string
          status: Database["public"]["Enums"]["application_status"]
          updated_at: string
        }
        Insert: {
          answers?: Json
          applicant_user_id?: string | null
          batch_id?: string | null
          created_at?: string
          decision_note?: string | null
          email: string
          full_name: string
          id?: string
          invitation_id?: string | null
          organization_id: string
          phone?: string | null
          program_id?: string | null
          resume_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score?: number | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Update: {
          answers?: Json
          applicant_user_id?: string | null
          batch_id?: string | null
          created_at?: string
          decision_note?: string | null
          email?: string
          full_name?: string
          id?: string
          invitation_id?: string | null
          organization_id?: string
          phone?: string | null
          program_id?: string | null
          resume_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score?: number | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_batch_id_organization_id_fkey"
            columns: ["batch_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "applications_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "organization_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      assignments: {
        Row: {
          batch_id: string | null
          course_id: string | null
          created_at: string
          created_by: string | null
          due_at: string | null
          id: string
          instructions: string | null
          max_score: number
          organization_id: string
          published_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          batch_id?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          id?: string
          instructions?: string | null
          max_score?: number
          organization_id: string
          published_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          id?: string
          instructions?: string | null
          max_score?: number
          organization_id?: string
          published_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_batch_id_organization_id_fkey"
            columns: ["batch_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "assignments_course_id_organization_id_fkey"
            columns: ["course_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      attendance: {
        Row: {
          check_in_at: string | null
          check_out_at: string | null
          corrected_by: string | null
          created_at: string
          id: string
          note: string | null
          organization_id: string
          source: string
          status: string
          updated_at: string
          user_id: string
          work_date: string
        }
        Insert: {
          check_in_at?: string | null
          check_out_at?: string | null
          corrected_by?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Update: {
          check_in_at?: string | null
          check_out_at?: string | null
          corrected_by?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          changed_fields: string[] | null
          created_at: string
          domain: string
          id: number
          new_data: Json | null
          old_data: Json | null
          organization_id: string | null
          record_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          changed_fields?: string[] | null
          created_at?: string
          domain: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id?: string | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          changed_fields?: string[] | null
          created_at?: string
          domain?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id?: string | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_staff: {
        Row: {
          assigned_by: string | null
          batch_id: string
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["batch_staff_role"]
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          batch_id: string
          created_at?: string
          organization_id: string
          role: Database["public"]["Enums"]["batch_staff_role"]
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          batch_id?: string
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["batch_staff_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_staff_batch_id_organization_id_fkey"
            columns: ["batch_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "batch_staff_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      batches: {
        Row: {
          capacity: number | null
          code: string | null
          created_at: string
          ends_on: string | null
          id: string
          name: string
          organization_id: string
          program_id: string
          starts_on: string | null
          status: string
          updated_at: string
        }
        Insert: {
          capacity?: number | null
          code?: string | null
          created_at?: string
          ends_on?: string | null
          id?: string
          name: string
          organization_id: string
          program_id: string
          starts_on?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          capacity?: number | null
          code?: string | null
          created_at?: string
          ends_on?: string | null
          id?: string
          name?: string
          organization_id?: string
          program_id?: string
          starts_on?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batches_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      budgets: {
        Row: {
          alert_threshold_pct: number
          alerted_at: string | null
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          department_id: string | null
          fiscal_year: number | null
          id: string
          name: string
          organization_id: string
          owner_user_id: string | null
          period_end: string
          period_start: string
          program_id: string | null
          project_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          alert_threshold_pct?: number
          alerted_at?: string | null
          amount: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          department_id?: string | null
          fiscal_year?: number | null
          id?: string
          name: string
          organization_id: string
          owner_user_id?: string | null
          period_end: string
          period_start: string
          program_id?: string | null
          project_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          alert_threshold_pct?: number
          alerted_at?: string | null
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          department_id?: string | null
          fiscal_year?: number | null
          id?: string
          name?: string
          organization_id?: string
          owner_user_id?: string | null
          period_end?: string
          period_start?: string
          program_id?: string | null
          project_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_category_id_organization_id_fkey"
            columns: ["category_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "budgets_department_id_organization_id_fkey"
            columns: ["department_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "budgets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_organization_id_owner_user_id_fkey"
            columns: ["organization_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "budgets_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "budgets_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      certificate_templates: {
        Row: {
          archived_at: string | null
          builtin_key: string | null
          created_at: string
          created_by: string | null
          document_type: string
          html: string | null
          id: string
          kind: string
          name: string
          organization_id: string
          page_size: string
          updated_at: string
          variables: Json
        }
        Insert: {
          archived_at?: string | null
          builtin_key?: string | null
          created_at?: string
          created_by?: string | null
          document_type?: string
          html?: string | null
          id?: string
          kind?: string
          name: string
          organization_id: string
          page_size?: string
          updated_at?: string
          variables?: Json
        }
        Update: {
          archived_at?: string | null
          builtin_key?: string | null
          created_at?: string
          created_by?: string | null
          document_type?: string
          html?: string | null
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          page_size?: string
          updated_at?: string
          variables?: Json
        }
        Relationships: [
          {
            foreignKeyName: "certificate_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          batch_id: string | null
          created_at: string
          document_type: string
          drive_file_id: string | null
          drive_url: string | null
          enrollment_id: string | null
          expires_at: string | null
          id: string
          issued_at: string
          issued_by: string | null
          kind: Database["public"]["Enums"]["certificate_kind"]
          metadata: Json
          organization_id: string
          pdf_path: string | null
          program_id: string | null
          recipient_email: string | null
          recipient_name: string
          revoked_at: string | null
          revoked_reason: string | null
          template_id: string | null
          title: string
          user_id: string | null
          verification_code: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          document_type?: string
          drive_file_id?: string | null
          drive_url?: string | null
          enrollment_id?: string | null
          expires_at?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          kind?: Database["public"]["Enums"]["certificate_kind"]
          metadata?: Json
          organization_id: string
          pdf_path?: string | null
          program_id?: string | null
          recipient_email?: string | null
          recipient_name: string
          revoked_at?: string | null
          revoked_reason?: string | null
          template_id?: string | null
          title: string
          user_id?: string | null
          verification_code: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          document_type?: string
          drive_file_id?: string | null
          drive_url?: string | null
          enrollment_id?: string | null
          expires_at?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          kind?: Database["public"]["Enums"]["certificate_kind"]
          metadata?: Json
          organization_id?: string
          pdf_path?: string | null
          program_id?: string | null
          recipient_email?: string | null
          recipient_name?: string
          revoked_at?: string | null
          revoked_reason?: string | null
          template_id?: string | null
          title?: string
          user_id?: string | null
          verification_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificates_batch_id_organization_id_fkey"
            columns: ["batch_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "certificates_enrollment_id_organization_id_fkey"
            columns: ["enrollment_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "certificates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "certificates_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string | null
          last_read_message_id: string | null
          muted_until: string | null
          notify: Database["public"]["Enums"]["notify_level"]
          organization_id: string
          role: Database["public"]["Enums"]["conversation_role"]
          user_id: string
        }
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string | null
          last_read_message_id?: string | null
          muted_until?: string | null
          notify?: Database["public"]["Enums"]["notify_level"]
          organization_id: string
          role?: Database["public"]["Enums"]["conversation_role"]
          user_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string | null
          last_read_message_id?: string | null
          muted_until?: string | null
          notify?: Database["public"]["Enums"]["notify_level"]
          organization_id?: string
          role?: Database["public"]["Enums"]["conversation_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_organization_id_fkey"
            columns: ["conversation_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "conversation_members_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      conversation_states: {
        Row: {
          conversation_id: string
          counted_from: string | null
          delivered_at: string | null
          muted_until: string | null
          notify: Database["public"]["Enums"]["notify_level"]
          organization_id: string
          read_at: string | null
          user_id: string
          wrote_at: string | null
        }
        Insert: {
          conversation_id: string
          counted_from?: string | null
          delivered_at?: string | null
          muted_until?: string | null
          notify?: Database["public"]["Enums"]["notify_level"]
          organization_id: string
          read_at?: string | null
          user_id: string
          wrote_at?: string | null
        }
        Update: {
          conversation_id?: string
          counted_from?: string | null
          delivered_at?: string | null
          muted_until?: string | null
          notify?: Database["public"]["Enums"]["notify_level"]
          organization_id?: string
          read_at?: string | null
          user_id?: string
          wrote_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_states_conversation_id_organization_id_fkey"
            columns: ["conversation_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      conversations: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          direct_key: string | null
          is_project_thread: boolean
          is_internal: boolean
          id: string
          is_private: boolean
          kind: Database["public"]["Enums"]["conversation_kind"]
          last_message_at: string | null
          name: string | null
          organization_id: string
          project_id: string | null
          slug: string | null
          team_id: string | null
          topic: string | null
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          direct_key?: string | null
          is_project_thread?: boolean
          is_internal?: boolean
          id?: string
          is_private?: boolean
          kind: Database["public"]["Enums"]["conversation_kind"]
          last_message_at?: string | null
          name?: string | null
          organization_id: string
          project_id?: string | null
          slug?: string | null
          team_id?: string | null
          topic?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          direct_key?: string | null
          is_project_thread?: boolean
          is_internal?: boolean
          id?: string
          is_private?: boolean
          kind?: Database["public"]["Enums"]["conversation_kind"]
          last_message_at?: string | null
          name?: string | null
          organization_id?: string
          project_id?: string | null
          slug?: string | null
          team_id?: string | null
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "conversations_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      courses: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          position: number
          program_id: string | null
          slug: string
          status: Database["public"]["Enums"]["publish_status"]
          summary: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          position?: number
          program_id?: string | null
          slug: string
          status?: Database["public"]["Enums"]["publish_status"]
          summary?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          position?: number
          program_id?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["publish_status"]
          summary?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      departments: {
        Row: {
          archived_at: string | null
          created_at: string
          description: string | null
          head_user_id: string | null
          id: string
          name: string
          organization_id: string
          parent_id: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          description?: string | null
          head_user_id?: string | null
          id?: string
          name: string
          organization_id: string
          parent_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          description?: string | null
          head_user_id?: string | null
          id?: string
          name?: string
          organization_id?: string
          parent_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_head_user_id_fkey"
            columns: ["organization_id", "head_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "departments_parent_id_organization_id_fkey"
            columns: ["parent_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      document_permissions: {
        Row: {
          access: Database["public"]["Enums"]["document_access"]
          created_at: string
          document_id: string
          granted_by: string | null
          id: string
          organization_id: string
          team_id: string | null
          user_id: string | null
        }
        Insert: {
          access?: Database["public"]["Enums"]["document_access"]
          created_at?: string
          document_id: string
          granted_by?: string | null
          id?: string
          organization_id: string
          team_id?: string | null
          user_id?: string | null
        }
        Update: {
          access?: Database["public"]["Enums"]["document_access"]
          created_at?: string
          document_id?: string
          granted_by?: string | null
          id?: string
          organization_id?: string
          team_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_permissions_document_id_organization_id_fkey"
            columns: ["document_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "document_permissions_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "document_permissions_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      document_versions: {
        Row: {
          change_note: string | null
          checksum: string | null
          created_at: string
          created_by: string | null
          document_id: string
          file_name: string | null
          id: string
          mime_type: string | null
          organization_id: string
          size_bytes: number | null
          storage_path: string | null
          version: number
        }
        Insert: {
          change_note?: string | null
          checksum?: string | null
          created_at?: string
          created_by?: string | null
          document_id: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          organization_id: string
          size_bytes?: number | null
          storage_path?: string | null
          version: number
        }
        Update: {
          change_note?: string | null
          checksum?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          organization_id?: string
          size_bytes?: number | null
          storage_path?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_organization_id_fkey"
            columns: ["document_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      documents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          content: string | null
          created_at: string
          current_version: number
          deleted_at: string | null
          description: string | null
          expires_at: string | null
          folder_path: string
          id: string
          kind: string
          organization_id: string
          owner_id: string | null
          project_id: string | null
          requires_approval: boolean
          team_id: string | null
          title: string
          updated_at: string
          url: string | null
          visibility: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          content?: string | null
          created_at?: string
          current_version?: number
          deleted_at?: string | null
          description?: string | null
          expires_at?: string | null
          folder_path?: string
          id?: string
          kind?: string
          organization_id: string
          owner_id?: string | null
          project_id?: string | null
          requires_approval?: boolean
          team_id?: string | null
          title: string
          updated_at?: string
          url?: string | null
          visibility?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          content?: string | null
          created_at?: string
          current_version?: number
          deleted_at?: string | null
          description?: string | null
          expires_at?: string | null
          folder_path?: string
          id?: string
          kind?: string
          organization_id?: string
          owner_id?: string | null
          project_id?: string | null
          requires_approval?: boolean
          team_id?: string | null
          title?: string
          updated_at?: string
          url?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "documents_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      email_events: {
        Row: {
          email_log_id: string | null
          id: number
          occurred_at: string | null
          payload: Json
          provider_event_id: string
          provider_message_id: string | null
          received_at: string
          type: string
        }
        Insert: {
          email_log_id?: string | null
          id?: never
          occurred_at?: string | null
          payload: Json
          provider_event_id: string
          provider_message_id?: string | null
          received_at?: string
          type: string
        }
        Update: {
          email_log_id?: string | null
          id?: never
          occurred_at?: string | null
          payload?: Json
          provider_event_id?: string
          provider_message_id?: string | null
          received_at?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_events_email_log_id_fkey"
            columns: ["email_log_id"]
            isOneToOne: false
            referencedRelation: "email_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      email_logs: {
        Row: {
          category: Database["public"]["Enums"]["notification_category"]
          created_at: string
          failure_reason: string | null
          from_email: string
          id: string
          organization_id: string | null
          outbox_id: string | null
          provider: string
          provider_message_id: string | null
          status: Database["public"]["Enums"]["email_status"]
          status_updated_at: string
          subject: string
          tags: Json
          template: string
          to_email: string
        }
        Insert: {
          category: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          failure_reason?: string | null
          from_email: string
          id?: string
          organization_id?: string | null
          outbox_id?: string | null
          provider?: string
          provider_message_id?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          status_updated_at?: string
          subject: string
          tags?: Json
          template: string
          to_email: string
        }
        Update: {
          category?: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          failure_reason?: string | null
          from_email?: string
          id?: string
          organization_id?: string | null
          outbox_id?: string | null
          provider?: string
          provider_message_id?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          status_updated_at?: string
          subject?: string
          tags?: Json
          template?: string
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_logs_outbox_id_fkey"
            columns: ["outbox_id"]
            isOneToOne: false
            referencedRelation: "email_outbox"
            referencedColumns: ["id"]
          },
        ]
      }
      email_outbox: {
        Row: {
          attempts: number
          category: Database["public"]["Enums"]["notification_category"]
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string | null
          is_essential: boolean
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          organization_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: Database["public"]["Enums"]["outbox_status"]
          template: string
          to_email: string
          to_user_id: string | null
          variables: Json
        }
        Insert: {
          attempts?: number
          category: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string | null
          is_essential?: boolean
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          organization_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["outbox_status"]
          template: string
          to_email: string
          to_user_id?: string | null
          variables?: Json
        }
        Update: {
          attempts?: number
          category?: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string | null
          is_essential?: boolean
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          organization_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["outbox_status"]
          template?: string
          to_email?: string
          to_user_id?: string | null
          variables?: Json
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      email_suppressions: {
        Row: {
          created_at: string
          email: string
          reason: string
          source: string | null
        }
        Insert: {
          created_at?: string
          email: string
          reason: string
          source?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          reason?: string
          source?: string | null
        }
        Relationships: []
      }
      employee_profiles: {
        Row: {
          created_at: string
          department_id: string | null
          employee_code: string | null
          employment_type: Database["public"]["Enums"]["employment_type"]
          end_date: string | null
          executive_title: string | null
          job_title: string | null
          manager_user_id: string | null
          organization_id: string
          start_date: string | null
          updated_at: string
          user_id: string
          work_location: string | null
        }
        Insert: {
          created_at?: string
          department_id?: string | null
          employee_code?: string | null
          employment_type?: Database["public"]["Enums"]["employment_type"]
          end_date?: string | null
          executive_title?: string | null
          job_title?: string | null
          manager_user_id?: string | null
          organization_id: string
          start_date?: string | null
          updated_at?: string
          user_id: string
          work_location?: string | null
        }
        Update: {
          created_at?: string
          department_id?: string | null
          employee_code?: string | null
          employment_type?: Database["public"]["Enums"]["employment_type"]
          end_date?: string | null
          executive_title?: string | null
          job_title?: string | null
          manager_user_id?: string | null
          organization_id?: string
          start_date?: string | null
          updated_at?: string
          user_id?: string
          work_location?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_profiles_department_id_organization_id_fkey"
            columns: ["department_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "employee_profiles_organization_id_manager_user_id_fkey"
            columns: ["organization_id", "manager_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "employee_profiles_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      employment_records: {
        Row: {
          created_at: string
          created_by: string | null
          department_id: string | null
          effective_date: string
          employment_type: Database["public"]["Enums"]["employment_type"] | null
          id: string
          job_title: string | null
          kind: string
          notes: string | null
          organization_id: string
          salary_amount: number | null
          salary_currency: string | null
          salary_period: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          effective_date: string
          employment_type?:
            | Database["public"]["Enums"]["employment_type"]
            | null
          id?: string
          job_title?: string | null
          kind: string
          notes?: string | null
          organization_id: string
          salary_amount?: number | null
          salary_currency?: string | null
          salary_period?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          effective_date?: string
          employment_type?:
            | Database["public"]["Enums"]["employment_type"]
            | null
          id?: string
          job_title?: string | null
          kind?: string
          notes?: string | null
          organization_id?: string
          salary_amount?: number | null
          salary_currency?: string | null
          salary_period?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employment_records_department_id_organization_id_fkey"
            columns: ["department_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "employment_records_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      enrollments: {
        Row: {
          batch_id: string | null
          completed_at: string | null
          created_at: string
          enrolled_at: string
          id: string
          mentor_user_id: string | null
          organization_id: string
          program_id: string
          progress: number
          status: Database["public"]["Enums"]["enrollment_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          batch_id?: string | null
          completed_at?: string | null
          created_at?: string
          enrolled_at?: string
          id?: string
          mentor_user_id?: string | null
          organization_id: string
          program_id: string
          progress?: number
          status?: Database["public"]["Enums"]["enrollment_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          batch_id?: string | null
          completed_at?: string | null
          created_at?: string
          enrolled_at?: string
          id?: string
          mentor_user_id?: string | null
          organization_id?: string
          program_id?: string
          progress?: number
          status?: Database["public"]["Enums"]["enrollment_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_batch_id_organization_id_fkey"
            columns: ["batch_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "enrollments_organization_id_mentor_user_id_fkey"
            columns: ["organization_id", "mentor_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "enrollments_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "enrollments_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      evaluations: {
        Row: {
          created_at: string
          enrollment_id: string | null
          evaluator_id: string
          feedback: string | null
          id: string
          kind: string
          learner_user_id: string
          max_score: number
          organization_id: string
          published_at: string | null
          rubric: Json
          score: number | null
          status: string
          submission_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          enrollment_id?: string | null
          evaluator_id?: string
          feedback?: string | null
          id?: string
          kind?: string
          learner_user_id: string
          max_score?: number
          organization_id: string
          published_at?: string | null
          rubric?: Json
          score?: number | null
          status?: string
          submission_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          enrollment_id?: string | null
          evaluator_id?: string
          feedback?: string | null
          id?: string
          kind?: string
          learner_user_id?: string
          max_score?: number
          organization_id?: string
          published_at?: string | null
          rubric?: Json
          score?: number | null
          status?: string
          submission_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "evaluations_enrollment_id_organization_id_fkey"
            columns: ["enrollment_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "evaluations_organization_id_learner_user_id_fkey"
            columns: ["organization_id", "learner_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "evaluations_submission_id_organization_id_fkey"
            columns: ["submission_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "submissions"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      expense_approvals: {
        Row: {
          approver_id: string
          created_at: string
          decision: string
          expense_id: string
          id: string
          note: string | null
          organization_id: string
        }
        Insert: {
          approver_id: string
          created_at?: string
          decision: string
          expense_id: string
          id?: string
          note?: string | null
          organization_id: string
        }
        Update: {
          approver_id?: string
          created_at?: string
          decision?: string
          expense_id?: string
          id?: string
          note?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_approvals_expense_id_organization_id_fkey"
            columns: ["expense_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          archived_at: string | null
          code: string | null
          created_at: string
          gl_code: string | null
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          archived_at?: string | null
          code?: string | null
          created_at?: string
          gl_code?: string | null
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          archived_at?: string | null
          code?: string | null
          created_at?: string
          gl_code?: string | null
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          budget_id: string | null
          category_id: string | null
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string | null
          expense_date: string
          id: string
          organization_id: string
          program_id: string | null
          project_id: string | null
          receipt_path: string | null
          reimbursed_at: string | null
          status: string
          submitted_at: string | null
          submitted_by: string
          title: string
          updated_at: string
        }
        Insert: {
          amount: number
          budget_id?: string | null
          category_id?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          expense_date: string
          id?: string
          organization_id: string
          program_id?: string | null
          project_id?: string | null
          receipt_path?: string | null
          reimbursed_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number
          budget_id?: string | null
          category_id?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          organization_id?: string
          program_id?: string | null
          project_id?: string | null
          receipt_path?: string | null
          reimbursed_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_budget_id_organization_id_fkey"
            columns: ["budget_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "expenses_category_id_organization_id_fkey"
            columns: ["category_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "expenses_organization_id_submitted_by_fkey"
            columns: ["organization_id", "submitted_by"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "expenses_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "expenses_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      financial_transactions: {
        Row: {
          amount: number
          budget_id: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string
          expense_id: string | null
          id: string
          invoice_id: string | null
          kind: string
          occurred_on: string
          organization_id: string
          payment_id: string | null
          program_id: string | null
          project_id: string | null
        }
        Insert: {
          amount: number
          budget_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          kind: string
          occurred_on: string
          organization_id: string
          payment_id?: string | null
          program_id?: string | null
          project_id?: string | null
        }
        Update: {
          amount?: number
          budget_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          occurred_on?: string
          organization_id?: string
          payment_id?: string | null
          program_id?: string | null
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financial_transactions_budget_id_organization_id_fkey"
            columns: ["budget_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "financial_transactions_category_id_organization_id_fkey"
            columns: ["category_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "financial_transactions_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "financial_transactions_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      holidays: {
        Row: {
          holiday_date: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          holiday_date: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          holiday_date?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      intern_profiles: {
        Row: {
          created_at: string
          degree: string | null
          department_id: string | null
          end_date: string | null
          graduation_year: number | null
          institution: string | null
          organization_id: string
          start_date: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          degree?: string | null
          department_id?: string | null
          end_date?: string | null
          graduation_year?: number | null
          institution?: string | null
          organization_id: string
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          degree?: string | null
          department_id?: string | null
          end_date?: string | null
          graduation_year?: number | null
          institution?: string | null
          organization_id?: string
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intern_profiles_department_id_organization_id_fkey"
            columns: ["department_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "intern_profiles_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          amount: number | null
          description: string
          id: string
          invoice_id: string
          organization_id: string
          position: number
          quantity: number
          unit_price: number
        }
        Insert: {
          amount?: number | null
          description: string
          id?: string
          invoice_id: string
          organization_id: string
          position?: number
          quantity?: number
          unit_price: number
        }
        Update: {
          amount?: number | null
          description?: string
          id?: string
          invoice_id?: string
          organization_id?: string
          position?: number
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_organization_id_fkey"
            columns: ["invoice_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string | null
          currency: string
          customer_address: string | null
          customer_email: string | null
          customer_name: string
          due_date: string | null
          id: string
          issue_date: string
          notes: string | null
          number: string
          organization_id: string
          pdf_path: string | null
          program_id: string | null
          status: string
          subtotal: number
          tax: number
          total: number | null
          updated_at: string
        }
        Insert: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_address?: string | null
          customer_email?: string | null
          customer_name: string
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          number: string
          organization_id: string
          pdf_path?: string | null
          program_id?: string | null
          status?: string
          subtotal?: number
          tax?: number
          total?: number | null
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_address?: string | null
          customer_email?: string | null
          customer_name?: string
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          number?: string
          organization_id?: string
          pdf_path?: string | null
          program_id?: string | null
          status?: string
          subtotal?: number
          tax?: number
          total?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_program_id_organization_id_fkey"
            columns: ["program_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      jobs: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          expires_at: string | null
          finished_at: string | null
          id: string
          organization_id: string
          params: Json
          progress: number
          requested_by: string | null
          result: Json | null
          result_path: string | null
          started_at: string | null
          status: string
          type: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          expires_at?: string | null
          finished_at?: string | null
          id?: string
          organization_id: string
          params?: Json
          progress?: number
          requested_by?: string | null
          result?: Json | null
          result_path?: string | null
          started_at?: string | null
          status?: string
          type: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          expires_at?: string | null
          finished_at?: string | null
          id?: string
          organization_id?: string
          params?: Json
          progress?: number
          requested_by?: string | null
          result?: Json | null
          result_path?: string | null
          started_at?: string | null
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      labels: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "labels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balances: {
        Row: {
          allocated_days: number
          carried_over: number
          leave_type_id: string
          organization_id: string
          user_id: string
          year: number
        }
        Insert: {
          allocated_days?: number
          carried_over?: number
          leave_type_id: string
          organization_id: string
          user_id: string
          year: number
        }
        Update: {
          allocated_days?: number
          carried_over?: number
          leave_type_id?: string
          organization_id?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_balances_leave_type_id_organization_id_fkey"
            columns: ["leave_type_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "leave_balances_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          days: number
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          ends_on: string
          half_day: boolean
          id: string
          leave_type_id: string
          organization_id: string
          reason: string | null
          starts_on: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          days: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_on: string
          half_day?: boolean
          id?: string
          leave_type_id: string
          organization_id: string
          reason?: string | null
          starts_on: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          days?: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_on?: string
          half_day?: boolean
          id?: string
          leave_type_id?: string
          organization_id?: string
          reason?: string | null
          starts_on?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_leave_type_id_organization_id_fkey"
            columns: ["leave_type_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "leave_requests_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      leave_types: {
        Row: {
          annual_allowance_days: number | null
          archived_at: string | null
          code: string
          color: string
          id: string
          is_paid: boolean
          name: string
          organization_id: string
          requires_approval: boolean
        }
        Insert: {
          annual_allowance_days?: number | null
          archived_at?: string | null
          code: string
          color?: string
          id?: string
          is_paid?: boolean
          name: string
          organization_id: string
          requires_approval?: boolean
        }
        Update: {
          annual_allowance_days?: number | null
          archived_at?: string | null
          code?: string
          color?: string
          id?: string
          is_paid?: boolean
          name?: string
          organization_id?: string
          requires_approval?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_progress: {
        Row: {
          completed_at: string
          lesson_id: string
          organization_id: string
          user_id: string
        }
        Insert: {
          completed_at?: string
          lesson_id: string
          organization_id: string
          user_id?: string
        }
        Update: {
          completed_at?: string
          lesson_id?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_progress_lesson_id_organization_id_fkey"
            columns: ["lesson_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      lessons: {
        Row: {
          content: string | null
          course_id: string
          created_at: string
          duration_minutes: number | null
          id: string
          is_published: boolean
          organization_id: string
          position: number
          title: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          content?: string | null
          course_id: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_published?: boolean
          organization_id: string
          position?: number
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          content?: string | null
          course_id?: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_published?: boolean
          organization_id?: string
          position?: number
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_organization_id_fkey"
            columns: ["course_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      listing_applications: {
        Row: {
          answers: Json
          api_key_id: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          listing_id: string
          notes: string | null
          organization_id: string
          phone: string | null
          resume_file_id: string | null
          resume_name: string | null
          resume_url: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_origin: string | null
          status: string
          updated_at: string
        }
        Insert: {
          answers?: Json
          api_key_id?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          listing_id: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          resume_file_id?: string | null
          resume_name?: string | null
          resume_url?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_origin?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          answers?: Json
          api_key_id?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          listing_id?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          resume_file_id?: string | null
          resume_name?: string | null
          resume_url?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_origin?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      listings: {
        Row: {
          apply_by: string | null
          arrangement: string | null
          availability: string
          commitment: string | null
          created_at: string
          created_by: string | null
          department: string | null
          details: Json
          duration: string | null
          employment_type: string | null
          id: string
          kind: string
          location: string | null
          nice_to_have: string[]
          organization_id: string
          outcomes: string[]
          published_at: string | null
          requirements: string[]
          requirements_short: string | null
          responsibilities: string[]
          seats: number | null
          slug: string
          starts_on: string | null
          status: string
          summary: string
          title: string
          updated_at: string
        }
        Insert: {
          apply_by?: string | null
          arrangement?: string | null
          availability?: string
          commitment?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          details?: Json
          duration?: string | null
          employment_type?: string | null
          id?: string
          kind: string
          location?: string | null
          nice_to_have?: string[]
          organization_id: string
          outcomes?: string[]
          published_at?: string | null
          requirements?: string[]
          requirements_short?: string | null
          responsibilities?: string[]
          seats?: number | null
          slug: string
          starts_on?: string | null
          status?: string
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          apply_by?: string | null
          arrangement?: string | null
          availability?: string
          commitment?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          details?: Json
          duration?: string | null
          employment_type?: string | null
          id?: string
          kind?: string
          location?: string | null
          nice_to_have?: string[]
          organization_id?: string
          outcomes?: string[]
          published_at?: string | null
          requirements?: string[]
          requirements_short?: string | null
          responsibilities?: string[]
          seats?: number | null
          slug?: string
          starts_on?: string | null
          status?: string
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      membership_roles: {
        Row: {
          assigned_by: string | null
          created_at: string
          membership_id: string
          organization_id: string
          role_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          membership_id: string
          organization_id: string
          role_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          membership_id?: string
          organization_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_roles_membership_id_organization_id_fkey"
            columns: ["membership_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "membership_roles_role_id_organization_id_fkey"
            columns: ["role_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      mentor_profiles: {
        Row: {
          availability: string | null
          bio: string | null
          capacity: number
          created_at: string
          focus_areas: string[]
          is_accepting: boolean
          organization_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          availability?: string | null
          bio?: string | null
          capacity?: number
          created_at?: string
          focus_areas?: string[]
          is_accepting?: boolean
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          availability?: string | null
          bio?: string | null
          capacity?: number
          created_at?: string
          focus_areas?: string[]
          is_accepting?: boolean
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentor_profiles_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      mentorship_sessions: {
        Row: {
          agenda: string | null
          created_at: string
          duration_minutes: number
          enrollment_id: string | null
          id: string
          mentee_user_id: string
          mentor_user_id: string
          notes: string | null
          organization_id: string
          scheduled_at: string
          status: string
          updated_at: string
        }
        Insert: {
          agenda?: string | null
          created_at?: string
          duration_minutes?: number
          enrollment_id?: string | null
          id?: string
          mentee_user_id: string
          mentor_user_id: string
          notes?: string | null
          organization_id: string
          scheduled_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          agenda?: string | null
          created_at?: string
          duration_minutes?: number
          enrollment_id?: string | null
          id?: string
          mentee_user_id?: string
          mentor_user_id?: string
          notes?: string | null
          organization_id?: string
          scheduled_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentorship_sessions_enrollment_id_organization_id_fkey"
            columns: ["enrollment_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "mentorship_sessions_organization_id_mentee_user_id_fkey"
            columns: ["organization_id", "mentee_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "mentorship_sessions_organization_id_mentor_user_id_fkey"
            columns: ["organization_id", "mentor_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      message_attachments: {
        Row: {
          conversation_id: string
          created_at: string
          file_name: string
          id: string
          message_id: string
          mime_type: string | null
          organization_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          conversation_id: string
          created_at?: string
          file_name: string
          id?: string
          message_id: string
          mime_type?: string | null
          organization_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          conversation_id?: string
          created_at?: string
          file_name?: string
          id?: string
          message_id?: string
          mime_type?: string | null
          organization_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_attachments_message_id_conversation_id_fkey"
            columns: ["message_id", "conversation_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "conversation_id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          conversation_id: string
          created_at: string
          emoji: string
          message_id: string
          organization_id: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          emoji: string
          message_id: string
          organization_id: string
          user_id?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          emoji?: string
          message_id?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_message_id_conversation_id_fkey"
            columns: ["message_id", "conversation_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "conversation_id"]
          },
        ]
      }
      messages: {
        Row: {
          author_id: string | null
          body: string
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          is_system: boolean
          last_reply_at: string | null
          mentioned_user_ids: string[]
          organization_id: string
          parent_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          reply_count: number
          search: unknown
        }
        Insert: {
          author_id?: string | null
          body: string
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          is_system?: boolean
          last_reply_at?: string | null
          mentioned_user_ids?: string[]
          organization_id: string
          parent_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          reply_count?: number
          search?: unknown
        }
        Update: {
          author_id?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          is_system?: boolean
          last_reply_at?: string | null
          mentioned_user_ids?: string[]
          organization_id?: string
          parent_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          reply_count?: number
          search?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_organization_id_fkey"
            columns: ["conversation_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "messages_parent_id_conversation_id_fkey"
            columns: ["parent_id", "conversation_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id", "conversation_id"]
          },
        ]
      }
      milestones: {
        Row: {
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          name: string
          organization_id: string
          position: number
          project_id: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          name: string
          organization_id: string
          position?: number
          project_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          name?: string
          organization_id?: string
          position?: number
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          category: Database["public"]["Enums"]["notification_category"]
          email: boolean
          in_app: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          category: Database["public"]["Enums"]["notification_category"]
          email?: boolean
          in_app?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: Database["public"]["Enums"]["notification_category"]
          email?: boolean
          in_app?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          digest_frequency: Database["public"]["Enums"]["digest_frequency"]
          emails_paused: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          digest_frequency?: Database["public"]["Enums"]["digest_frequency"]
          emails_paused?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          digest_frequency?: Database["public"]["Enums"]["digest_frequency"]
          emails_paused?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string | null
          archived_at: string | null
          body: string | null
          category: Database["public"]["Enums"]["notification_category"]
          created_at: string
          data: Json
          id: string
          link: string | null
          organization_id: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          archived_at?: string | null
          body?: string | null
          category: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          data?: Json
          id?: string
          link?: string | null
          organization_id?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          archived_at?: string | null
          body?: string | null
          category?: Database["public"]["Enums"]["notification_category"]
          created_at?: string
          data?: Json
          id?: string
          link?: string | null
          organization_id?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitation_projects: {
        Row: {
          access: Database["public"]["Enums"]["project_role"]
          invitation_id: string
          organization_id: string
          project_id: string
        }
        Insert: {
          access?: Database["public"]["Enums"]["project_role"]
          invitation_id: string
          organization_id: string
          project_id: string
        }
        Update: {
          access?: Database["public"]["Enums"]["project_role"]
          invitation_id?: string
          organization_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitation_projects_invitation_id_organization_id_fkey"
            columns: ["invitation_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_invitations"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "organization_invitation_projects_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organization_invitation_roles: {
        Row: {
          invitation_id: string
          organization_id: string
          role_id: string
        }
        Insert: {
          invitation_id: string
          organization_id: string
          role_id: string
        }
        Update: {
          invitation_id?: string
          organization_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitation_roles_invitation_id_organization_i_fkey"
            columns: ["invitation_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_invitations"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "organization_invitation_roles_role_id_organization_id_fkey"
            columns: ["role_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          last_sent_at: string | null
          message: string | null
          organization_id: string
          person_kind: Database["public"]["Enums"]["person_kind"] | null
          revoked_at: string | null
          revoked_by: string | null
          send_count: number
          status: Database["public"]["Enums"]["invitation_status"]
          team_id: string | null
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string | null
          message?: string | null
          organization_id: string
          person_kind?: Database["public"]["Enums"]["person_kind"] | null
          revoked_at?: string | null
          revoked_by?: string | null
          send_count?: number
          status?: Database["public"]["Enums"]["invitation_status"]
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string | null
          message?: string | null
          organization_id?: string
          person_kind?: Database["public"]["Enums"]["person_kind"] | null
          revoked_at?: string | null
          revoked_by?: string | null
          send_count?: number
          status?: Database["public"]["Enums"]["invitation_status"]
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          joined_at: string
          member_number: number | null
          organization_id: string
          removed_at: string | null
          status: Database["public"]["Enums"]["membership_status"]
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          member_number?: number | null
          organization_id: string
          removed_at?: string | null
          status?: Database["public"]["Enums"]["membership_status"]
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          member_number?: number | null
          organization_id?: string
          removed_at?: string | null
          status?: Database["public"]["Enums"]["membership_status"]
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          branding: Json
          default_locale: string
          email_sender_name: string | null
          features: Json
          organization_id: string
          timezone: string
          updated_at: string
          week_starts_on: number
        }
        Insert: {
          branding?: Json
          default_locale?: string
          email_sender_name?: string | null
          features?: Json
          organization_id: string
          timezone?: string
          updated_at?: string
          week_starts_on?: number
        }
        Update: {
          branding?: Json
          default_locale?: string
          email_sender_name?: string | null
          features?: Json
          organization_id?: string
          timezone?: string
          updated_at?: string
          week_starts_on?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          logo_path: string | null
          name: string
          slug: string
          suspended_at: string | null
          suspended_reason: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          logo_path?: string | null
          name: string
          slug: string
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          logo_path?: string | null
          name?: string
          slug?: string
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          direction: string
          expense_id: string | null
          id: string
          invoice_id: string | null
          method: string
          notes: string | null
          organization_id: string
          paid_at: string
          provider: string | null
          provider_payment_id: string | null
          recorded_by: string | null
          reference: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          direction: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          method?: string
          notes?: string | null
          organization_id: string
          paid_at?: string
          provider?: string | null
          provider_payment_id?: string | null
          recorded_by?: string | null
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          direction?: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          method?: string
          notes?: string | null
          organization_id?: string
          paid_at?: string
          provider?: string | null
          provider_payment_id?: string | null
          recorded_by?: string | null
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_expense_id_organization_id_fkey"
            columns: ["expense_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "payments_invoice_id_organization_id_fkey"
            columns: ["invoice_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "payments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_reviews: {
        Row: {
          created_at: string
          cycle: string
          goals: Json
          id: string
          manager_assessment: string | null
          organization_id: string
          period_end: string | null
          period_start: string | null
          rating: number | null
          reviewee_id: string
          reviewer_id: string
          self_assessment: string | null
          shared_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          cycle: string
          goals?: Json
          id?: string
          manager_assessment?: string | null
          organization_id: string
          period_end?: string | null
          period_start?: string | null
          rating?: number | null
          reviewee_id: string
          reviewer_id: string
          self_assessment?: string | null
          shared_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          cycle?: string
          goals?: Json
          id?: string
          manager_assessment?: string | null
          organization_id?: string
          period_end?: string | null
          period_start?: string | null
          rating?: number | null
          reviewee_id?: string
          reviewer_id?: string
          self_assessment?: string | null
          shared_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_reviews_organization_id_reviewee_id_fkey"
            columns: ["organization_id", "reviewee_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "performance_reviews_organization_id_reviewer_id_fkey"
            columns: ["organization_id", "reviewer_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      platform_admins: {
        Row: { created_at: string; granted_by: string | null; note: string | null; user_id: string }
        Insert: { created_at?: string; granted_by?: string | null; note?: string | null; user_id: string }
        Update: { created_at?: string; granted_by?: string | null; note?: string | null; user_id?: string }
        Relationships: []
      }
      platform_audit_log: {
        Row: { action: string; actor_email: string; actor_id: string | null; created_at: string; details: Json; id: number; summary: string; target_id: string | null; target_type: string }
        Insert: { action: string; actor_email: string; actor_id?: string | null; created_at?: string; details?: Json; id?: never; summary: string; target_id?: string | null; target_type: string }
        Update: { action?: string; actor_email?: string; actor_id?: string | null; created_at?: string; details?: Json; id?: never; summary?: string; target_id?: string | null; target_type?: string }
        Relationships: []
      }
      permissions: {
        Row: {
          description: string
          domain: string
          is_sensitive: boolean
          key: string
        }
        Insert: {
          description: string
          domain: string
          is_sensitive?: boolean
          key: string
        }
        Update: {
          description?: string
          domain?: string
          is_sensitive?: boolean
          key?: string
        }
        Relationships: []
      }
      profile_details: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          date_of_birth: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          emergency_contact_relation: string | null
          gender: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          gender?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          gender?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_details_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          bio: string | null
          created_at: string
          display_name: string | null
          email: string
          full_name: string | null
          headline: string | null
          id: string
          last_seen_at: string | null
          locale: string
          onboarded_at: string | null
          phone: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          email: string
          full_name?: string | null
          headline?: string | null
          id: string
          last_seen_at?: string | null
          locale?: string
          onboarded_at?: string | null
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          email?: string
          full_name?: string | null
          headline?: string | null
          id?: string
          last_seen_at?: string | null
          locale?: string
          onboarded_at?: string | null
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      programs: {
        Row: {
          accepting_applications: boolean
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          duration_weeks: number | null
          format: string | null
          id: string
          organization_id: string
          slug: string
          status: Database["public"]["Enums"]["publish_status"]
          summary: string | null
          title: string
          updated_at: string
        }
        Insert: {
          accepting_applications?: boolean
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_weeks?: number | null
          format?: string | null
          id?: string
          organization_id: string
          slug: string
          status?: Database["public"]["Enums"]["publish_status"]
          summary?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          accepting_applications?: boolean
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_weeks?: number | null
          format?: string | null
          id?: string
          organization_id?: string
          slug?: string
          status?: Database["public"]["Enums"]["publish_status"]
          summary?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          added_by: string | null
          created_at: string
          organization_id: string
          project_id: string
          role: Database["public"]["Enums"]["project_role"]
          user_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          organization_id: string
          project_id: string
          role?: Database["public"]["Enums"]["project_role"]
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          organization_id?: string
          project_id?: string
          role?: Database["public"]["Enums"]["project_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "project_members_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      project_role_access: {
        Row: {
          access: Database["public"]["Enums"]["project_role"]
          added_by: string | null
          created_at: string
          organization_id: string
          project_id: string
          role_id: string
        }
        Insert: {
          access?: Database["public"]["Enums"]["project_role"]
          added_by?: string | null
          created_at?: string
          organization_id: string
          project_id: string
          role_id: string
        }
        Update: {
          access?: Database["public"]["Enums"]["project_role"]
          added_by?: string | null
          created_at?: string
          organization_id?: string
          project_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_role_access_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "project_role_access_role_id_organization_id_fkey"
            columns: ["role_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      projects: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          id: string
          key: string
          lead_user_id: string | null
          name: string
          next_task_number: number
          organization_id: string
          start_date: string | null
          status: Database["public"]["Enums"]["project_status"]
          target_date: string | null
          team_id: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["project_visibility"]
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          key: string
          lead_user_id?: string | null
          name: string
          next_task_number?: number
          organization_id: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          target_date?: string | null
          team_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          key?: string
          lead_user_id?: string | null
          name?: string
          next_task_number?: number
          organization_id?: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          target_date?: string | null
          team_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_organization_id_lead_user_id_fkey"
            columns: ["organization_id", "lead_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "projects_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          organization_id: string
          permission_key: string
          role_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          permission_key: string
          role_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_id_organization_id_fkey"
            columns: ["role_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          grants_all: boolean
          is_external: boolean
          id: string
          is_system: boolean
          key: string
          name: string
          organization_id: string
          position: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          grants_all?: boolean
          is_external?: boolean
          id?: string
          is_system?: boolean
          key: string
          name: string
          organization_id: string
          position?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          grants_all?: boolean
          is_external?: boolean
          id?: string
          is_system?: boolean
          key?: string
          name?: string
          organization_id?: string
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sprints: {
        Row: {
          created_at: string
          ends_on: string
          goal: string | null
          id: string
          name: string
          organization_id: string
          project_id: string
          starts_on: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          goal?: string | null
          id?: string
          name: string
          organization_id: string
          project_id: string
          starts_on: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          goal?: string | null
          id?: string
          name?: string
          organization_id?: string
          project_id?: string
          starts_on?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprints_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      student_profiles: {
        Row: {
          created_at: string
          degree: string | null
          graduation_year: number | null
          institution: string | null
          organization_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          degree?: string | null
          graduation_year?: number | null
          institution?: string | null
          organization_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          degree?: string | null
          graduation_year?: number | null
          institution?: string | null
          organization_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_profiles_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      submissions: {
        Row: {
          assignment_id: string
          attachment_path: string | null
          content: string | null
          created_at: string
          id: string
          link_url: string | null
          organization_id: string
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          assignment_id: string
          attachment_path?: string | null
          content?: string | null
          created_at?: string
          id?: string
          link_url?: string | null
          organization_id: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          assignment_id?: string
          attachment_path?: string | null
          content?: string | null
          created_at?: string
          id?: string
          link_url?: string | null
          organization_id?: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "submissions_assignment_id_organization_id_fkey"
            columns: ["assignment_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      subscription_events: {
        Row: {
          created_at: string
          id: number
          organization_id: string | null
          payload: Json
          processed_at: string | null
          provider: string
          provider_event_id: string
          type: string
        }
        Insert: {
          created_at?: string
          id?: never
          organization_id?: string | null
          payload: Json
          processed_at?: string | null
          provider: string
          provider_event_id: string
          type: string
        }
        Update: {
          created_at?: string
          id?: never
          organization_id?: string | null
          payload?: Json
          processed_at?: string | null
          provider?: string
          provider_event_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          organization_id: string
          plan: string
          provider: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          seats: number | null
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          cancel_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id: string
          plan?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seats?: number | null
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id?: string
          plan?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seats?: number | null
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      task_activity: {
        Row: {
          action: string
          actor_id: string | null
          changes: Json
          created_at: string
          id: number
          organization_id: string
          project_id: string
          task_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          changes?: Json
          created_at?: string
          id?: never
          organization_id: string
          project_id: string
          task_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          changes?: Json
          created_at?: string
          id?: never
          organization_id?: string
          project_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_activity_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_assignees: {
        Row: {
          assigned_by: string | null
          created_at: string
          organization_id: string
          project_id: string
          task_id: string
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          organization_id: string
          project_id: string
          task_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          organization_id?: string
          project_id?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "task_assignees_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          organization_id: string
          project_id: string
          size_bytes: number | null
          storage_path: string
          task_id: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          organization_id: string
          project_id: string
          size_bytes?: number | null
          storage_path: string
          task_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          organization_id?: string
          project_id?: string
          size_bytes?: number | null
          storage_path?: string
          task_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          is_internal: boolean
          id: string
          mentioned_user_ids: string[]
          organization_id: string
          project_id: string
          task_id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          is_internal?: boolean
          id?: string
          mentioned_user_ids?: string[]
          organization_id: string
          project_id: string
          task_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          is_internal?: boolean
          id?: string
          mentioned_user_ids?: string[]
          organization_id?: string
          project_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_dependencies: {
        Row: {
          created_at: string
          created_by: string | null
          depends_on_task_id: string
          organization_id: string
          project_id: string
          task_id: string
          type: Database["public"]["Enums"]["task_dependency_type"]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          depends_on_task_id: string
          organization_id: string
          project_id: string
          task_id: string
          type?: Database["public"]["Enums"]["task_dependency_type"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          depends_on_task_id?: string
          organization_id?: string
          project_id?: string
          task_id?: string
          type?: Database["public"]["Enums"]["task_dependency_type"]
        }
        Relationships: [
          {
            foreignKeyName: "task_dependencies_depends_on_task_id_organization_id_fkey"
            columns: ["depends_on_task_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "task_dependencies_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_evaluations: {
        Row: {
          created_at: string
          evaluatee_id: string
          evaluator_id: string
          feedback: string | null
          id: string
          is_shared: boolean
          organization_id: string
          project_id: string
          rubric: Json
          score: number | null
          task_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          evaluatee_id: string
          evaluator_id: string
          feedback?: string | null
          id?: string
          is_shared?: boolean
          organization_id: string
          project_id: string
          rubric?: Json
          score?: number | null
          task_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          evaluatee_id?: string
          evaluator_id?: string
          feedback?: string | null
          id?: string
          is_shared?: boolean
          organization_id?: string
          project_id?: string
          rubric?: Json
          score?: number | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_evaluations_organization_id_evaluatee_id_fkey"
            columns: ["organization_id", "evaluatee_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "task_evaluations_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_labels: {
        Row: {
          label_id: string
          organization_id: string
          project_id: string
          task_id: string
        }
        Insert: {
          label_id: string
          organization_id: string
          project_id: string
          task_id: string
        }
        Update: {
          label_id?: string
          organization_id?: string
          project_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_labels_label_id_organization_id_fkey"
            columns: ["label_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "task_labels_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_statuses: {
        Row: {
          category: Database["public"]["Enums"]["task_status_category"]
          color: string
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
          position: number
          project_id: string
        }
        Insert: {
          category: Database["public"]["Enums"]["task_status_category"]
          color?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          position?: number
          project_id: string
        }
        Update: {
          category?: Database["public"]["Enums"]["task_status_category"]
          color?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          position?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_statuses_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          due_at: string | null
          estimate_minutes: number | null
          estimate_points: number | null
          id: string
          milestone_id: string | null
          number: number
          organization_id: string
          parent_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          search: unknown
          sprint_id: string | null
          start_date: string | null
          status_id: string
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          estimate_minutes?: number | null
          estimate_points?: number | null
          id?: string
          milestone_id?: string | null
          number: number
          organization_id: string
          parent_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id: string
          search?: unknown
          sprint_id?: string | null
          start_date?: string | null
          status_id: string
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          estimate_minutes?: number | null
          estimate_points?: number | null
          id?: string
          milestone_id?: string | null
          number?: number
          organization_id?: string
          parent_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string
          search?: unknown
          sprint_id?: string | null
          start_date?: string | null
          status_id?: string
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_milestone_id_project_id_fkey"
            columns: ["milestone_id", "project_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_parent_id_project_id_fkey"
            columns: ["parent_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_organization_id_fkey"
            columns: ["project_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "tasks_sprint_id_project_id_fkey"
            columns: ["sprint_id", "project_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_status_id_project_id_fkey"
            columns: ["status_id", "project_id"]
            isOneToOne: false
            referencedRelation: "task_statuses"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      team_members: {
        Row: {
          added_by: string | null
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["team_role"]
          team_id: string
          user_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          organization_id: string
          role?: Database["public"]["Enums"]["team_role"]
          team_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["team_role"]
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "team_members_team_id_organization_id_fkey"
            columns: ["team_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      teams: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string | null
          id: string
          is_private: boolean
          name: string
          organization_id: string
          slug: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          id?: string
          is_private?: boolean
          name: string
          organization_id: string
          slug: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          id?: string
          is_private?: boolean
          name?: string
          organization_id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_department_id_organization_id_fkey"
            columns: ["department_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          created_at: string
          ended_at: string | null
          id: string
          minutes: number | null
          note: string | null
          organization_id: string
          project_id: string
          started_at: string
          task_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          ended_at?: string | null
          id?: string
          minutes?: number | null
          note?: string | null
          organization_id: string
          project_id: string
          started_at: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          id?: string
          minutes?: number | null
          note?: string | null
          organization_id?: string
          project_id?: string
          started_at?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      todo_lists: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string | null
          position: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id?: string | null
          position?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string | null
          position?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_lists_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      todo_reminders: {
        Row: {
          created_at: string
          id: string
          remind_at: string
          sent_at: string | null
          todo_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          remind_at: string
          sent_at?: string | null
          todo_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          remind_at?: string
          sent_at?: string | null
          todo_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_reminders_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todos: {
        Row: {
          completed_at: string | null
          created_at: string
          due_at: string | null
          id: string
          list_id: string | null
          notes: string | null
          organization_id: string | null
          position: number
          task_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          list_id?: string | null
          notes?: string | null
          organization_id?: string | null
          position?: number
          task_id?: string | null
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          list_id?: string | null
          notes?: string | null
          organization_id?: string | null
          position?: number
          task_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todos_list_id_user_id_fkey"
            columns: ["list_id", "user_id"]
            isOneToOne: false
            referencedRelation: "todo_lists"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "todos_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todos_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_profiles: {
        Row: {
          bio: string | null
          created_at: string
          expertise: string[]
          is_active: boolean
          max_batches: number | null
          organization_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          bio?: string | null
          created_at?: string
          expertise?: string[]
          is_active?: boolean
          max_batches?: number | null
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          expertise?: string[]
          is_active?: boolean
          max_batches?: number | null
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainer_profiles_organization_id_user_id_fkey"
            columns: ["organization_id", "user_id"]
            isOneToOne: true
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
        ]
      }
      usage_records: {
        Row: {
          id: number
          metric: string
          organization_id: string
          period_end: string
          period_start: string
          quantity: number
          recorded_at: string
        }
        Insert: {
          id?: never
          metric: string
          organization_id: string
          period_end: string
          period_start: string
          quantity: number
          recorded_at?: string
        }
        Update: {
          id?: never
          metric?: string
          organization_id?: string
          period_end?: string
          period_start?: string
          quantity?: number
          recorded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workshop_registrations: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          organization_id: string
          status: string
          user_id: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name: string
          id?: string
          organization_id: string
          status?: string
          user_id?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          organization_id?: string
          status?: string
          user_id?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workshop_registrations_workshop_id_organization_id_fkey"
            columns: ["workshop_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      workshops: {
        Row: {
          capacity: number | null
          created_at: string
          description: string | null
          ends_at: string | null
          facilitator_user_id: string | null
          format: string
          id: string
          is_public: boolean
          location: string | null
          meeting_url: string | null
          organization_id: string
          slug: string
          starts_at: string
          status: Database["public"]["Enums"]["publish_status"]
          title: string
          topic: string | null
          updated_at: string
        }
        Insert: {
          capacity?: number | null
          created_at?: string
          description?: string | null
          ends_at?: string | null
          facilitator_user_id?: string | null
          format?: string
          id?: string
          is_public?: boolean
          location?: string | null
          meeting_url?: string | null
          organization_id: string
          slug: string
          starts_at: string
          status?: Database["public"]["Enums"]["publish_status"]
          title: string
          topic?: string | null
          updated_at?: string
        }
        Update: {
          capacity?: number | null
          created_at?: string
          description?: string | null
          ends_at?: string | null
          facilitator_user_id?: string | null
          format?: string
          id?: string
          is_public?: boolean
          location?: string | null
          meeting_url?: string | null
          organization_id?: string
          slug?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["publish_status"]
          title?: string
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workshops_organization_id_facilitator_user_id_fkey"
            columns: ["organization_id", "facilitator_user_id"]
            isOneToOne: false
            referencedRelation: "organization_memberships"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "workshops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      api_certificate: {
        Args: { p_hash: string; p_code: string; p_client?: string }
        Returns: Json
      }
      api_authenticate: {
        Args: { p_hash: string; p_need?: string; p_origin?: string }
        Returns: Json
      }
      api_listings: {
        Args: { p_hash: string; p_kind?: string; p_availability?: string; p_department?: string; p_phase?: string; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      api_listing: {
        Args: { p_hash: string; p_ref: string }
        Returns: Json
      }
      api_submit_application: {
        Args: { p_hash: string; p_listing: string; p_full_name: string; p_email: string; p_phone: string; p_answers: Json; p_origin?: string; p_client?: string }
        Returns: Json
      }
      api_attach_resume: {
        Args: { p_hash: string; p_application_id: string; p_file_id: string; p_url: string; p_name: string }
        Returns: undefined
      }
      api_discard_application: {
        Args: { p_hash: string; p_application_id: string }
        Returns: undefined
      }
      api_applications: {
        Args: { p_hash: string; p_listing?: string; p_kind?: string; p_status?: string; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      api_application: {
        Args: { p_hash: string; p_id: string }
        Returns: Json
      }
      create_api_key: {
        Args: { p_organization_id: string; p_name: string; p_kind: string; p_origins?: string[] }
        Returns: Json
      }
      revoke_api_key: {
        Args: { p_key_id: string }
        Returns: undefined
      }
      attach_certificate_file: {
        Args: { p_certificate_id: string; p_file_id: string; p_url: string }
        Returns: undefined
      }
      approve_access_request: {
        Args: { p_name: string; p_request_id: string; p_slug: string }
        Returns: {
          email: string
          expires_at: string
          organization_id: string
          token: string
        }[]
      }
      decline_access_request: {
        Args: { p_note?: string; p_request_id: string }
        Returns: undefined
      }
      submit_access_request: {
        Args: {
          p_contact_name: string
          p_email: string
          p_message?: string
          p_organization_name: string
          p_phone?: string
          p_team_size?: string
          p_website?: string
        }
        Returns: string
      }
      delete_role: {
        Args: { p_role_id: string }
        Returns: undefined
      }
      save_role: {
        Args: {
          p_description: string
          p_name: string
          p_organization_id: string
          p_permissions: string[]
          p_role_id: string
        }
        Returns: string
      }
      my_project_access: {
        Args: { p_project_id: string }
        Returns: string
      }
      project_people: {
        Args: { p_project_id: string }
        Returns: {
          access: string
          email: string
          full_name: string
          is_external: boolean
          user_id: string
        }[]
      }
      set_invitation_projects: {
        Args: {
          p_access?: Database["public"]["Enums"]["project_role"]
          p_invitation_id: string
          p_project_ids: string[]
        }
        Returns: undefined
      }
      set_member_role: {
        Args: { p_membership_id: string; p_role_id: string }
        Returns: undefined
      }
      accept_invitation: { Args: { p_token: string }; Returns: string }
      claim_email_outbox: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          category: Database["public"]["Enums"]["notification_category"]
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string | null
          is_essential: boolean
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          organization_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: Database["public"]["Enums"]["outbox_status"]
          template: string
          to_email: string
          to_user_id: string | null
          variables: Json
        }[]
        SetofOptions: {
          from: "*"
          to: "email_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_email_outbox: {
        Args: { p_error?: string; p_outbox_id: string; p_success: boolean }
        Returns: undefined
      }
      create_invitation: {
        Args: {
          p_email: string
          p_expires_in_days?: number
          p_message?: string
          p_organization_id: string
          p_person_kind?: Database["public"]["Enums"]["person_kind"]
          p_role_ids: string[]
          p_team_id?: string
        }
        Returns: {
          expires_at: string
          invitation_id: string
          token: string
        }[]
      }
      create_organization: {
        Args: { p_name: string; p_slug: string }
        Returns: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          logo_path: string | null
          name: string
          slug: string
          updated_at: string
          website: string | null
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decide_expense: {
        Args: { p_approve: boolean; p_expense_id: string; p_note?: string }
        Returns: undefined
      }
      decide_leave_request: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string }
        Returns: undefined
      }
      enqueue_email: {
        Args: {
          p_category: Database["public"]["Enums"]["notification_category"]
          p_idempotency_key?: string
          p_is_essential?: boolean
          p_organization_id?: string
          p_template: string
          p_to_email: string
          p_to_user_id?: string
          p_variables?: Json
        }
        Returns: string
      }
      get_invitation: { Args: { p_token: string }; Returns: Json }
      get_or_create_direct_conversation: {
        Args: { p_organization_id: string; p_other_user_id: string }
        Returns: string
      }
      job_is_authorized: { Args: { p_job_id: string }; Returns: boolean }
      link_letter: {
        Args: { p_certificate_id: string; p_user_id: string }
        Returns: undefined
      }
      conversation_receipts: {
        Args: { p_conversation_id: string }
        Returns: {
          delivered_at: string | null
          read_at: string | null
          since: string | null
          user_id: string | null
        }[]
      }
      mark_chats_delivered: { Args: never; Returns: undefined }
      mark_conversation_read: {
        Args: { p_conversation_id: string; p_up_to: string }
        Returns: undefined
      }
      my_chat_unread: {
        Args: { p_organization_id: string }
        Returns: {
          conversation_id: string
          mentions: number
          muted: boolean
          unread: number
        }[]
      }
      set_conversation_notifications: {
        Args: {
          p_conversation_id: string
          p_muted_until?: string
          p_notify: Database["public"]["Enums"]["notify_level"]
        }
        Returns: undefined
      }
      mark_all_notifications_read: {
        Args: { p_organization_id?: string }
        Returns: number
      }
      my_organizations: {
        Args: never
        Returns: {
          is_owner: boolean
          logo_path: string
          membership_id: string
          name: string
          organization_id: string
          permissions: string[]
          role_keys: string[]
          slug: string
        }[]
      }
      my_unread_counts: {
        Args: { p_organization_id: string }
        Returns: {
          conversation_id: string
          mentions: number
          unread: number
        }[]
      }
      resend_invitation: {
        Args: { p_expires_in_days?: number; p_invitation_id: string }
        Returns: {
          expires_at: string
          token: string
        }[]
      }
      revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      verify_certificate: { Args: { p_code: string }; Returns: Json }
    }
    Enums: {
      application_status:
        | "submitted"
        | "under_review"
        | "shortlisted"
        | "accepted"
        | "rejected"
        | "withdrawn"
      batch_staff_role: "trainer" | "mentor" | "coordinator"
      certificate_kind: "participation" | "completion" | "competency"
      conversation_kind: "direct" | "group" | "channel"
      conversation_role: "owner" | "admin" | "member"
      digest_frequency: "off" | "daily" | "weekly"
      document_access: "view" | "comment" | "edit"
      email_status:
        | "accepted"
        | "sent"
        | "delivered"
        | "delivery_delayed"
        | "bounced"
        | "complained"
        | "failed"
      employment_type:
        | "full_time"
        | "part_time"
        | "contract"
        | "internship"
        | "volunteer"
      enrollment_status: "active" | "completed" | "withdrawn" | "failed"
      invitation_status: "pending" | "accepted" | "revoked" | "expired"
      membership_status: "active" | "suspended" | "removed"
      notification_category:
        | "security"
        | "account"
        | "organization"
        | "members"
        | "teams"
        | "projects"
        | "tasks"
        | "messaging"
        | "academy"
        | "onboarding"
        | "hr"
        | "finance"
        | "documents"
        | "billing"
        | "system"
      notify_level: "all" | "mentions" | "none"
      outbox_status:
        | "queued"
        | "processing"
        | "sent"
        | "failed"
        | "cancelled"
        | "suppressed"
      person_kind: "employee" | "intern" | "student" | "trainer" | "mentor"
      project_role: "lead" | "member" | "viewer"
      project_status:
        | "planned"
        | "active"
        | "on_hold"
        | "completed"
        | "archived"
      project_visibility: "organization" | "private"
      publish_status: "draft" | "published" | "archived"
      task_dependency_type: "blocks" | "relates_to" | "duplicates"
      task_priority: "none" | "low" | "medium" | "high" | "urgent"
      task_status_category:
        | "backlog"
        | "unstarted"
        | "started"
        | "review"
        | "completed"
        | "cancelled"
      task_type: "epic" | "story" | "task" | "bug" | "subtask"
      team_role: "lead" | "member"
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
      application_status: [
        "submitted",
        "under_review",
        "shortlisted",
        "accepted",
        "rejected",
        "withdrawn",
      ],
      batch_staff_role: ["trainer", "mentor", "coordinator"],
      certificate_kind: ["participation", "completion", "competency"],
      conversation_kind: ["direct", "group", "channel"],
      conversation_role: ["owner", "admin", "member"],
      digest_frequency: ["off", "daily", "weekly"],
      document_access: ["view", "comment", "edit"],
      email_status: [
        "accepted",
        "sent",
        "delivered",
        "delivery_delayed",
        "bounced",
        "complained",
        "failed",
      ],
      employment_type: [
        "full_time",
        "part_time",
        "contract",
        "internship",
        "volunteer",
      ],
      enrollment_status: ["active", "completed", "withdrawn", "failed"],
      invitation_status: ["pending", "accepted", "revoked", "expired"],
      membership_status: ["active", "suspended", "removed"],
      notification_category: [
        "security",
        "account",
        "organization",
        "members",
        "teams",
        "projects",
        "tasks",
        "messaging",
        "academy",
        "onboarding",
        "hr",
        "finance",
        "documents",
        "billing",
        "system",
      ],
      notify_level: ["all", "mentions", "none"],
      outbox_status: [
        "queued",
        "processing",
        "sent",
        "failed",
        "cancelled",
        "suppressed",
      ],
      person_kind: ["employee", "intern", "student", "trainer", "mentor"],
      project_role: ["lead", "member", "viewer"],
      project_status: ["planned", "active", "on_hold", "completed", "archived"],
      project_visibility: ["organization", "private"],
      publish_status: ["draft", "published", "archived"],
      task_dependency_type: ["blocks", "relates_to", "duplicates"],
      task_priority: ["none", "low", "medium", "high", "urgent"],
      task_status_category: [
        "backlog",
        "unstarted",
        "started",
        "review",
        "completed",
        "cancelled",
      ],
      task_type: ["epic", "story", "task", "bug", "subtask"],
      team_role: ["lead", "member"],
    },
  },
} as const

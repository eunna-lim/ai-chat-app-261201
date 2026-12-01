// Generated from the Supabase public schema.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      chat_messages: {
        Row: {
          content: string
          id: string
          position: number
          role: string
          session_id: string
        }
        Insert: {
          content: string
          id: string
          position: number
          role: string
          session_id: string
        }
        Update: {
          content?: string
          id?: string
          position?: number
          role?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_sessions: {
        Row: {
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Update: {
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_tool_uses: {
        Row: {
          arguments: string
          message_id: string
          position: number
          preview: string
          server_name: string
          status: string
          tool_id: string
          tool_name: string
        }
        Insert: {
          arguments?: string
          message_id: string
          position: number
          preview?: string
          server_name: string
          status: string
          tool_id: string
          tool_name: string
        }
        Update: {
          arguments?: string
          message_id?: string
          position?: number
          preview?: string
          server_name?: string
          status?: string
          tool_id?: string
          tool_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_tool_uses_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_connections: {
        Row: {
          server_id: string
          user_id: string
        }
        Insert: {
          server_id: string
          user_id: string
        }
        Update: {
          server_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_connections_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "mcp_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_servers: {
        Row: {
          args: string[]
          command: string
          cwd: string
          header_keys: string[]
          id: string
          name: string
          transport: string
          updated_at: string
          url: string
          user_id: string
        }
        Insert: {
          args?: string[]
          command?: string
          cwd?: string
          header_keys?: string[]
          id: string
          name: string
          transport: string
          updated_at: string
          url?: string
          user_id: string
        }
        Update: {
          args?: string[]
          command?: string
          cwd?: string
          header_keys?: string[]
          id?: string
          name?: string
          transport?: string
          updated_at?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
      user_state: {
        Row: {
          active_session_id: string | null
          selected_mcp_server_id: string | null
          user_id: string
        }
        Insert: {
          active_session_id?: string | null
          selected_mcp_server_id?: string | null
          user_id: string
        }
        Update: {
          active_session_id?: string | null
          selected_mcp_server_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_state_active_session_id_fkey"
            columns: ["active_session_id"]
            isOneToOne: false
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_state_selected_mcp_server_id_fkey"
            columns: ["selected_mcp_server_id"]
            isOneToOne: false
            referencedRelation: "mcp_servers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      save_chat_store: {
        Args: { active_id: string; sessions: Json }
        Returns: undefined
      }
      save_mcp_servers: { Args: { servers: Json }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

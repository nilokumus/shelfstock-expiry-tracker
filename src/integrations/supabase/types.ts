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
      batches: {
        Row: {
          created_at: string
          expiry: string | null
          id: string
          lot_no: string | null
          product_code: string
          quantity: number
          received_at: string
          shelf_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expiry?: string | null
          id?: string
          lot_no?: string | null
          product_code: string
          quantity?: number
          received_at?: string
          shelf_id: string
        }
        Update: {
          created_at?: string
          expiry?: string | null
          id?: string
          lot_no?: string | null
          product_code?: string
          quantity?: number
          received_at?: string
          shelf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batches_product_code_fkey"
            columns: ["product_code"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "batches_shelf_id_fkey"
            columns: ["shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_count_items: {
        Row: {
          adjustment_reason: string | null
          count_id: string
          counted: number | null
          expected: number
          id: string
          product_code: string
          shelf_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment_reason?: string | null
          count_id: string
          counted?: number | null
          expected?: number
          id?: string
          product_code: string
          shelf_id: string
        }
        Update: {
          adjustment_reason?: string | null
          count_id?: string
          counted?: number | null
          expected?: number
          id?: string
          product_code?: string
          shelf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_count_items_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "inventory_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_count_items_product_code_fkey"
            columns: ["product_code"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "inventory_count_items_shelf_id_fkey"
            columns: ["shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_counts: {
        Row: {
          approved_by: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          status: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: string
          warehouse_id: string
        }
        Update: {
          approved_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_counts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      product_prices: {
        Row: {
          code: string
          price: number
        }
        ComputedFields: never
        Insert: {
          code: string
          price?: number
        }
        Update: {
          code?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_code_fkey"
            columns: ["code"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
        ]
      }
      products: {
        Row: {
          archived_at: string | null
          category: string
          code: string
          created_at: string
          expiry: string | null
          name: string
          shelf: string
          shelf_id: string | null
          stock: number
          threshold: number
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category: string
          code: string
          created_at?: string
          expiry?: string | null
          name: string
          shelf: string
          shelf_id?: string | null
          stock?: number
          threshold?: number
          unit: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          code?: string
          created_at?: string
          expiry?: string | null
          name?: string
          shelf?: string
          shelf_id?: string | null
          stock?: number
          threshold?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_shelf_id_fkey"
            columns: ["shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_unit_fkey"
            columns: ["unit"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["code"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
        }
        Relationships: []
      }
      shelf_stocks: {
        Row: {
          product_code: string
          quantity: number
          shelf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          product_code: string
          quantity?: number
          shelf_id: string
          updated_at?: string
        }
        Update: {
          product_code?: string
          quantity?: number
          shelf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_stocks_product_code_fkey"
            columns: ["product_code"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "shelf_stocks_shelf_id_fkey"
            columns: ["shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
        ]
      }
      shelves: {
        Row: {
          created_at: string
          id: string
          name: string
          warehouse_id: string
          zone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          warehouse_id: string
          zone: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          warehouse_id?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelves_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          batch_id: string | null
          correction_of: string | null
          count_id: string | null
          created_at: string
          created_by: string | null
          id: string
          movement_type: string
          note: string | null
          product_code: string
          quantity: number
          shelf_id: string
          transfer_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          correction_of?: string | null
          count_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type: string
          note?: string | null
          product_code: string
          quantity: number
          shelf_id: string
          transfer_id?: string | null
        }
        Update: {
          batch_id?: string | null
          correction_of?: string | null
          count_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type?: string
          note?: string | null
          product_code?: string
          quantity?: number
          shelf_id?: string
          transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_correction_of_fkey"
            columns: ["correction_of"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "inventory_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_code_fkey"
            columns: ["product_code"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "stock_movements_shelf_id_fkey"
            columns: ["shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      transfers: {
        Row: {
          created_at: string
          created_by: string | null
          from_shelf_id: string
          id: string
          items: NonNullable<Json>
          note: string | null
          product_code: string
          quantity: number
          resolved_at: string | null
          resolved_by: string | null
          status: string
          to_shelf_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_shelf_id: string
          id?: string
          items?: NonNullable<Json>
          note?: string | null
          product_code: string
          quantity: number
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          to_shelf_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_shelf_id?: string
          id?: string
          items?: NonNullable<Json>
          note?: string | null
          product_code?: string
          quantity?: number
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          to_shelf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfers_from_shelf_id_fkey"
            columns: ["from_shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_product_code_fkey"
            columns: ["product_code"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfers_to_shelf_id_fkey"
            columns: ["to_shelf_id"]
            isOneToOne: false
            referencedRelation: "shelves"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          code: string
          created_at: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          name?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_warehouses: {
        Row: {
          created_at: string
          user_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
          warehouse_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_warehouses_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _add_stock: {
        Args: {
          _code: string
          _count?: string
          _expiry: string
          _note?: string
          _qty: number
          _shelf: string
          _transfer?: string
          _type: string
        }
        Returns: string
      }
      _default_shelf: { Args: { _zone: string }; Returns: string }
      _refresh_shelf_stock: {
        Args: { _code: string; _shelf: string }
        Returns: undefined
      }
      _remove_stock: {
        Args: {
          _allow_expired: boolean
          _code: string
          _count?: string
          _dest_shelf?: string
          _note?: string
          _qty: number
          _shelf: string
          _transfer?: string
          _type: string
        }
        Returns: undefined
      }
      _sync_product_stock: { Args: { _code: string }; Returns: number }
      _zone_for_category: { Args: { _category: string }; Returns: string }
      adjust_stock: { Args: { _code: string; _delta: number }; Returns: number }
      adjust_stock_in: {
        Args: { _code: string; _delta: number; _warehouse: string }
        Returns: number
      }
      complete_inventory_count: { Args: { _count: string }; Returns: undefined }
      correct_stock_movement: {
        Args: { _movement: string; _reason: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_stock_lead: { Args: Record<PropertyKey, never>; Returns: boolean }
      refresh_inventory_count: { Args: { _count: string }; Returns: undefined }
      resolve_transfer: {
        Args: { _accept: boolean; _transfer: string }
        Returns: undefined
      }
      start_inventory_count: {
        Args: { _note?: string; _warehouse: string }
        Returns: string
      }
      stock_in: {
        Args: {
          _code: string
          _expiry?: string
          _note?: string
          _qty: number
          _shelf: string
        }
        Returns: number
      }
      stock_out: {
        Args: {
          _code: string
          _note?: string
          _qty: number
          _warehouse: string
        }
        Returns: number
      }
      submit_inventory_count: { Args: { _count: string }; Returns: undefined }
      transfer_stock: {
        Args: {
          _code: string
          _from_shelf: string
          _note?: string
          _qty: number
          _to_shelf: string
        }
        Returns: string
      }
      user_warehouse_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
    }
    Enums: {
      app_role: "mudur" | "depo_sorumlusu" | "pastane_sefi" | "stajyer"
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
      app_role: ["mudur", "depo_sorumlusu", "pastane_sefi", "stajyer"],
    },
  },
} as const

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
  public: {
    Tables: {
      account_entries: {
        Row: {
          account_code: string
          amount: number
          created_at: string
          created_by: string | null
          description: string
          direction: string
          entry_code: string
          entry_date: string
          profile_code: string
          removed_at: string | null
          txn_code: string | null
        }
        Insert: {
          account_code: string
          amount: number
          created_at?: string
          created_by?: string | null
          description: string
          direction: string
          entry_code?: string
          entry_date: string
          profile_code: string
          removed_at?: string | null
          txn_code?: string | null
        }
        Update: {
          account_code?: string
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string
          direction?: string
          entry_code?: string
          entry_date?: string
          profile_code?: string
          removed_at?: string | null
          txn_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_entries_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "account_entries_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "account_entries_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "account_entries_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "account_entries_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "account_entries_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "account_entries_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["transfer_txn_code"]
          },
          {
            foreignKeyName: "account_entries_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["txn_code"]
          },
        ]
      }
      accounts: {
        Row: {
          account_code: string
          account_number: string | null
          account_ref: string | null
          bank_code: string
          created_at: string
          credit_limit: number | null
          currency: string
          cycle_close_day: number | null
          iban: string | null
          kind: string
          nickname: string | null
          product_name: string | null
          profile_code: string
          status: string
          updated_at: string
        }
        Insert: {
          account_code?: string
          account_number?: string | null
          account_ref?: string | null
          bank_code: string
          created_at?: string
          credit_limit?: number | null
          currency?: string
          cycle_close_day?: number | null
          iban?: string | null
          kind?: string
          nickname?: string | null
          product_name?: string | null
          profile_code: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_code?: string
          account_number?: string | null
          account_ref?: string | null
          bank_code?: string
          created_at?: string
          credit_limit?: number | null
          currency?: string
          cycle_close_day?: number | null
          iban?: string | null
          kind?: string
          nickname?: string | null
          product_name?: string | null
          profile_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "accounts_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      anomaly_dismissals: {
        Row: {
          created_at: string
          dismissal_code: string
          dismissed_by: string | null
          profile_code: string
          txn_code: string
        }
        Insert: {
          created_at?: string
          dismissal_code?: string
          dismissed_by?: string | null
          profile_code: string
          txn_code: string
        }
        Update: {
          created_at?: string
          dismissal_code?: string
          dismissed_by?: string | null
          profile_code?: string
          txn_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "anomaly_dismissals_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "anomaly_dismissals_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "anomaly_dismissals_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: true
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "anomaly_dismissals_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: true
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "anomaly_dismissals_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: true
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor: string | null
          at: string
          entity: string
          entity_code: string | null
          event_code: string
          payload: Json
          profile_code: string | null
        }
        Insert: {
          action: string
          actor?: string | null
          at?: string
          entity: string
          entity_code?: string | null
          event_code?: string
          payload?: Json
          profile_code?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          entity?: string
          entity_code?: string | null
          event_code?: string
          payload?: Json
          profile_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      balance_checkpoints: {
        Row: {
          account_code: string
          as_of: string
          balance: number
          checkpoint_code: string
          created_at: string
          created_by: string | null
          profile_code: string
          sms_code: string | null
          source: string
          stmt_code: string | null
        }
        Insert: {
          account_code: string
          as_of: string
          balance: number
          checkpoint_code?: string
          created_at?: string
          created_by?: string | null
          profile_code: string
          sms_code?: string | null
          source: string
          stmt_code?: string | null
        }
        Update: {
          account_code?: string
          as_of?: string
          balance?: number
          checkpoint_code?: string
          created_at?: string
          created_by?: string | null
          profile_code?: string
          sms_code?: string | null
          source?: string
          stmt_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "balance_checkpoints_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_sms_code_fkey"
            columns: ["sms_code"]
            isOneToOne: false
            referencedRelation: "sms_messages"
            referencedColumns: ["sms_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_stmt_code_fkey"
            columns: ["stmt_code"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["stmt_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_stmt_code_fkey"
            columns: ["stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["history_stmt_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_stmt_code_fkey"
            columns: ["stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["stmt_code"]
          },
          {
            foreignKeyName: "balance_checkpoints_stmt_code_fkey"
            columns: ["stmt_code"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["stmt_code"]
          },
        ]
      }
      banks: {
        Row: {
          bank_code: string
          created_at: string
          logo_path: string | null
          name: string
          sms_senders: string[]
        }
        Insert: {
          bank_code: string
          created_at?: string
          logo_path?: string | null
          name: string
          sms_senders?: string[]
        }
        Update: {
          bank_code?: string
          created_at?: string
          logo_path?: string | null
          name?: string
          sms_senders?: string[]
        }
        Relationships: []
      }
      broker_connections: {
        Row: {
          account_code: string
          connection_code: string
          created_at: string
          last_attempt_at: string | null
          last_error: string | null
          last_status: string | null
          last_synced_at: string | null
          portfolio_ref: string
          profile_code: string
          provider: string
          terms_tried: string[]
        }
        Insert: {
          account_code: string
          connection_code?: string
          created_at?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_status?: string | null
          last_synced_at?: string | null
          portfolio_ref: string
          profile_code: string
          provider: string
          terms_tried?: string[]
        }
        Update: {
          account_code?: string
          connection_code?: string
          created_at?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_status?: string | null
          last_synced_at?: string | null
          portfolio_ref?: string
          profile_code?: string
          provider?: string
          terms_tried?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "broker_connections_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_connections_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_connections_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_connections_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      broker_positions: {
        Row: {
          account_code: string
          as_of: string
          asset_class: string | null
          category: string | null
          cost_price: number | null
          currency: string
          exchange: string | null
          fetched_at: string
          folio: string | null
          holding_code: string
          isin: string
          issuer: string | null
          market_value: number | null
          name: string
          position_code: string
          prev_price: number | null
          price: number | null
          price_date: string | null
          price_in_pct: boolean
          product_type: string
          profile_code: string
          profit: number | null
          quantity: number
          symbol: string | null
        }
        Insert: {
          account_code: string
          as_of: string
          asset_class?: string | null
          category?: string | null
          cost_price?: number | null
          currency: string
          exchange?: string | null
          fetched_at?: string
          folio?: string | null
          holding_code: string
          isin: string
          issuer?: string | null
          market_value?: number | null
          name: string
          position_code?: string
          prev_price?: number | null
          price?: number | null
          price_date?: string | null
          price_in_pct: boolean
          product_type: string
          profile_code: string
          profit?: number | null
          quantity: number
          symbol?: string | null
        }
        Update: {
          account_code?: string
          as_of?: string
          asset_class?: string | null
          category?: string | null
          cost_price?: number | null
          currency?: string
          exchange?: string | null
          fetched_at?: string
          folio?: string | null
          holding_code?: string
          isin?: string
          issuer?: string | null
          market_value?: number | null
          name?: string
          position_code?: string
          prev_price?: number | null
          price?: number | null
          price_date?: string | null
          price_in_pct?: boolean
          product_type?: string
          profile_code?: string
          profit?: number | null
          quantity?: number
          symbol?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "broker_positions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_positions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_positions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_positions_holding_fkey"
            columns: ["profile_code", "holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["profile_code", "holding_code"]
          },
          {
            foreignKeyName: "broker_positions_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      broker_sips: {
        Row: {
          account_code: string
          completed_instalments: number | null
          currency: string
          external_id: string
          fetched_at: string
          frequency: string | null
          fund: string
          instalment_amount: number | null
          instalment_day: number | null
          isin: string
          last_instalment: string | null
          last_order_at: string | null
          last_order_message: string | null
          last_order_status: string | null
          next_instalment: string | null
          profile_code: string
          sip_code: string
          started_at: string | null
          status: string
          step_up: Json | null
        }
        Insert: {
          account_code: string
          completed_instalments?: number | null
          currency?: string
          external_id: string
          fetched_at?: string
          frequency?: string | null
          fund: string
          instalment_amount?: number | null
          instalment_day?: number | null
          isin: string
          last_instalment?: string | null
          last_order_at?: string | null
          last_order_message?: string | null
          last_order_status?: string | null
          next_instalment?: string | null
          profile_code: string
          sip_code?: string
          started_at?: string | null
          status: string
          step_up?: Json | null
        }
        Update: {
          account_code?: string
          completed_instalments?: number | null
          currency?: string
          external_id?: string
          fetched_at?: string
          frequency?: string | null
          fund?: string
          instalment_amount?: number | null
          instalment_day?: number | null
          isin?: string
          last_instalment?: string | null
          last_order_at?: string | null
          last_order_message?: string | null
          last_order_status?: string | null
          next_instalment?: string | null
          profile_code?: string
          sip_code?: string
          started_at?: string | null
          status?: string
          step_up?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "broker_sips_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_sips_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_sips_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_sips_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      broker_snapshots: {
        Row: {
          account_code: string
          as_of: string
          cash: number | null
          created_at: string
          currency: string
          estimated: boolean
          positions_value: number | null
          profile_code: string
          snapshot_code: string
          total_value: number
        }
        Insert: {
          account_code: string
          as_of: string
          cash?: number | null
          created_at?: string
          currency: string
          estimated?: boolean
          positions_value?: number | null
          profile_code: string
          snapshot_code?: string
          total_value: number
        }
        Update: {
          account_code?: string
          as_of?: string
          cash?: number | null
          created_at?: string
          currency?: string
          estimated?: boolean
          positions_value?: number | null
          profile_code?: string
          snapshot_code?: string
          total_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "broker_snapshots_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_snapshots_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_snapshots_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_snapshots_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      broker_transactions: {
        Row: {
          account_code: string
          action: string
          balance_after: number | null
          booked_at: string
          btx_code: string
          commission: number
          contract_ref: string | null
          created_at: string
          currency: string
          external_id: string
          holding_code: string | null
          is_reversal: boolean
          isin: string | null
          kind: string
          label: string
          net_amount: number
          profile_code: string
          quantity: number | null
          security_name: string | null
          symbol: string | null
          txn_code: string | null
          unit_price: number | null
        }
        Insert: {
          account_code: string
          action: string
          balance_after?: number | null
          booked_at: string
          btx_code?: string
          commission?: number
          contract_ref?: string | null
          created_at?: string
          currency: string
          external_id: string
          holding_code?: string | null
          is_reversal?: boolean
          isin?: string | null
          kind: string
          label: string
          net_amount: number
          profile_code: string
          quantity?: number | null
          security_name?: string | null
          symbol?: string | null
          txn_code?: string | null
          unit_price?: number | null
        }
        Update: {
          account_code?: string
          action?: string
          balance_after?: number | null
          booked_at?: string
          btx_code?: string
          commission?: number
          contract_ref?: string | null
          created_at?: string
          currency?: string
          external_id?: string
          holding_code?: string | null
          is_reversal?: boolean
          isin?: string | null
          kind?: string
          label?: string
          net_amount?: number
          profile_code?: string
          quantity?: number | null
          security_name?: string | null
          symbol?: string | null
          txn_code?: string | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "broker_transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "broker_transactions_holding_fkey"
            columns: ["profile_code", "holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["profile_code", "holding_code"]
          },
          {
            foreignKeyName: "broker_transactions_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "broker_transactions_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "broker_transactions_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "broker_transactions_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["transfer_txn_code"]
          },
          {
            foreignKeyName: "broker_transactions_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["txn_code"]
          },
        ]
      }
      budgets: {
        Row: {
          account_code: string | null
          amount_aed: number
          budget_code: string
          category_code: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          profile_code: string
          updated_at: string
        }
        Insert: {
          account_code?: string | null
          amount_aed: number
          budget_code?: string
          category_code?: string | null
          created_at?: string
          effective_from: string
          effective_to?: string | null
          profile_code: string
          updated_at?: string
        }
        Update: {
          account_code?: string | null
          amount_aed?: number
          budget_code?: string
          category_code?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          profile_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_account_fk"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "budgets_account_fk"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "budgets_account_fk"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "budgets_profile_code_category_code_fkey"
            columns: ["profile_code", "category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "budgets_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      card_transfers: {
        Row: {
          created_at: string
          from_txn_code: string
          profile_code: string
          to_txn_code: string
          transfer_code: string
        }
        Insert: {
          created_at?: string
          from_txn_code: string
          profile_code: string
          to_txn_code: string
          transfer_code?: string
        }
        Update: {
          created_at?: string
          from_txn_code?: string
          profile_code?: string
          to_txn_code?: string
          transfer_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_transfers_from_fkey"
            columns: ["profile_code", "from_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "card_transfers_from_fkey"
            columns: ["profile_code", "from_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "card_transfers_from_fkey"
            columns: ["profile_code", "from_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "card_transfers_from_fkey"
            columns: ["profile_code", "from_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "card_transfers_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "card_transfers_to_fkey"
            columns: ["profile_code", "to_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "card_transfers_to_fkey"
            columns: ["profile_code", "to_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "card_transfers_to_fkey"
            columns: ["profile_code", "to_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "card_transfers_to_fkey"
            columns: ["profile_code", "to_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
        ]
      }
      cards: {
        Row: {
          account_code: string
          bank_code: string
          card_code: string
          created_at: string
          first6: string | null
          holder_name: string | null
          is_supplementary: boolean
          last4: string
          profile_code: string
          status: string
          updated_at: string
          wallet_name: string | null
        }
        Insert: {
          account_code: string
          bank_code: string
          card_code?: string
          created_at?: string
          first6?: string | null
          holder_name?: string | null
          is_supplementary?: boolean
          last4: string
          profile_code: string
          status?: string
          updated_at?: string
          wallet_name?: string | null
        }
        Update: {
          account_code?: string
          bank_code?: string
          card_code?: string
          created_at?: string
          first6?: string | null
          holder_name?: string | null
          is_supplementary?: boolean
          last4?: string
          profile_code?: string
          status?: string
          updated_at?: string
          wallet_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cards_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "cards_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "cards_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "cards_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "cards_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      categories: {
        Row: {
          archived_at: string | null
          category_code: string
          color_token: string | null
          created_at: string
          icon: string | null
          kind: string
          name: string
          parent_code: string | null
          profile_code: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          category_code?: string
          color_token?: string | null
          created_at?: string
          icon?: string | null
          kind?: string
          name: string
          parent_code?: string | null
          profile_code: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          category_code?: string
          color_token?: string | null
          created_at?: string
          icon?: string | null
          kind?: string
          name?: string
          parent_code?: string | null
          profile_code?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "categories_profile_code_parent_code_fkey"
            columns: ["profile_code", "parent_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
        ]
      }
      category_rules: {
        Row: {
          active: boolean
          category_code: string
          conditions: Json
          created_at: string
          match_type: string
          name: string | null
          pattern: string
          pattern_upper: string | null
          priority: number
          profile_code: string
          rule_code: string
          source: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          category_code: string
          conditions?: Json
          created_at?: string
          match_type: string
          name?: string | null
          pattern: string
          pattern_upper?: string | null
          priority?: number
          profile_code: string
          rule_code?: string
          source?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_code?: string
          conditions?: Json
          created_at?: string
          match_type?: string
          name?: string | null
          pattern?: string
          pattern_upper?: string | null
          priority?: number
          profile_code?: string
          rule_code?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_rules_profile_code_category_code_fkey"
            columns: ["profile_code", "category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "category_rules_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      document_events: {
        Row: {
          created_at: string
          detail: Json
          doc_code: string
          event_code: string
          level: string
          message: string
          profile_code: string
          stage: string
        }
        Insert: {
          created_at?: string
          detail?: Json
          doc_code: string
          event_code?: string
          level?: string
          message: string
          profile_code: string
          stage: string
        }
        Update: {
          created_at?: string
          detail?: Json
          doc_code?: string
          event_code?: string
          level?: string
          message?: string
          profile_code?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_events_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      documents: {
        Row: {
          bank_code: string | null
          created_at: string
          doc_code: string
          kind: string | null
          original_filename: string
          parse_attempts: number
          parse_error: string | null
          parse_error_code: string | null
          parse_status: string
          parse_warnings: Json
          parsed_at: string | null
          parser_version: string | null
          profile_code: string
          sha256: string
          size_bytes: number
          source: string
          source_ref: string | null
          storage_path: string
          updated_at: string
        }
        Insert: {
          bank_code?: string | null
          created_at?: string
          doc_code?: string
          kind?: string | null
          original_filename: string
          parse_attempts?: number
          parse_error?: string | null
          parse_error_code?: string | null
          parse_status?: string
          parse_warnings?: Json
          parsed_at?: string | null
          parser_version?: string | null
          profile_code: string
          sha256: string
          size_bytes: number
          source: string
          source_ref?: string | null
          storage_path: string
          updated_at?: string
        }
        Update: {
          bank_code?: string | null
          created_at?: string
          doc_code?: string
          kind?: string | null
          original_filename?: string
          parse_attempts?: number
          parse_error?: string | null
          parse_error_code?: string | null
          parse_status?: string
          parse_warnings?: Json
          parsed_at?: string | null
          parser_version?: string | null
          profile_code?: string
          sha256?: string
          size_bytes?: number
          source?: string
          source_ref?: string | null
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "documents_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      email_events: {
        Row: {
          attachment_filename: string | null
          attachment_sha256: string | null
          created_at: string
          detail: string | null
          doc_code: string | null
          event_code: string
          profile_code: string
          provider_attachment_id: string
          provider_message_id: string
          route_code: string | null
          status: string
        }
        Insert: {
          attachment_filename?: string | null
          attachment_sha256?: string | null
          created_at?: string
          detail?: string | null
          doc_code?: string | null
          event_code?: string
          profile_code: string
          provider_attachment_id: string
          provider_message_id: string
          route_code?: string | null
          status: string
        }
        Update: {
          attachment_filename?: string | null
          attachment_sha256?: string | null
          created_at?: string
          detail?: string | null
          doc_code?: string | null
          event_code?: string
          profile_code?: string
          provider_attachment_id?: string
          provider_message_id?: string
          route_code?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_events_doc_fkey"
            columns: ["profile_code", "doc_code"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["profile_code", "doc_code"]
          },
          {
            foreignKeyName: "email_events_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "email_events_route_fkey"
            columns: ["profile_code", "route_code"]
            isOneToOne: false
            referencedRelation: "email_routes"
            referencedColumns: ["profile_code", "route_code"]
          },
        ]
      }
      email_mailboxes: {
        Row: {
          created_at: string
          enabled: boolean
          last_synced_at: string | null
          mailbox_code: string
          mailbox_email: string
          profile_code: string
          provider: string
          sync_state: Json
          updated_at: string
          watch_expires_at: string | null
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          last_synced_at?: string | null
          mailbox_code?: string
          mailbox_email: string
          profile_code: string
          provider: string
          sync_state?: Json
          updated_at?: string
          watch_expires_at?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          last_synced_at?: string | null
          mailbox_code?: string
          mailbox_email?: string
          profile_code?: string
          provider?: string
          sync_state?: Json
          updated_at?: string
          watch_expires_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_mailboxes_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      email_routes: {
        Row: {
          attachment_filename_regex: string | null
          bank_code: string
          created_at: string
          enabled: boolean
          gmail_label_filter: string[]
          mailbox_code: string
          profile_code: string
          route_code: string
          sender_allowlist: string[]
          subject_keywords: string[]
          updated_at: string
        }
        Insert: {
          attachment_filename_regex?: string | null
          bank_code: string
          created_at?: string
          enabled?: boolean
          gmail_label_filter?: string[]
          mailbox_code: string
          profile_code: string
          route_code?: string
          sender_allowlist?: string[]
          subject_keywords?: string[]
          updated_at?: string
        }
        Update: {
          attachment_filename_regex?: string | null
          bank_code?: string
          created_at?: string
          enabled?: boolean
          gmail_label_filter?: string[]
          mailbox_code?: string
          profile_code?: string
          route_code?: string
          sender_allowlist?: string[]
          subject_keywords?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_routes_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "email_routes_mailbox_fkey"
            columns: ["profile_code", "mailbox_code"]
            isOneToOne: false
            referencedRelation: "email_mailboxes"
            referencedColumns: ["profile_code", "mailbox_code"]
          },
          {
            foreignKeyName: "email_routes_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      fx_rates: {
        Row: {
          aed_per_unit: number
          as_of: string
          currency: string
          source: string
          updated_at: string
        }
        Insert: {
          aed_per_unit: number
          as_of: string
          currency: string
          source: string
          updated_at?: string
        }
        Update: {
          aed_per_unit?: number
          as_of?: string
          currency?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      holding_attachments: {
        Row: {
          attachment_code: string
          caption: string | null
          created_at: string
          created_by: string | null
          file_name: string
          holding_code: string
          mime_type: string
          profile_code: string
          size_bytes: number
          storage_path: string
        }
        Insert: {
          attachment_code?: string
          caption?: string | null
          created_at?: string
          created_by?: string | null
          file_name: string
          holding_code: string
          mime_type: string
          profile_code: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          attachment_code?: string
          caption?: string | null
          created_at?: string
          created_by?: string | null
          file_name?: string
          holding_code?: string
          mime_type?: string
          profile_code?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "holding_attachments_holding_code_fkey"
            columns: ["holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["holding_code"]
          },
          {
            foreignKeyName: "holding_attachments_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      holding_flows: {
        Row: {
          amount: number
          amount_aed: number
          created_at: string
          created_by: string | null
          external_ref: string | null
          flow_code: string
          flow_date: string
          holding_code: string
          kind: string
          notes: string | null
          profile_code: string
          removed_at: string | null
          source: string
          superseded_by: string | null
          txn_code: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          amount_aed: number
          created_at?: string
          created_by?: string | null
          external_ref?: string | null
          flow_code?: string
          flow_date: string
          holding_code: string
          kind: string
          notes?: string | null
          profile_code: string
          removed_at?: string | null
          source: string
          superseded_by?: string | null
          txn_code?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          amount_aed?: number
          created_at?: string
          created_by?: string | null
          external_ref?: string | null
          flow_code?: string
          flow_date?: string
          holding_code?: string
          kind?: string
          notes?: string | null
          profile_code?: string
          removed_at?: string | null
          source?: string
          superseded_by?: string | null
          txn_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "holding_flows_holding_fkey"
            columns: ["profile_code", "holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["profile_code", "holding_code"]
          },
          {
            foreignKeyName: "holding_flows_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "holding_flows_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "holding_flows_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "holding_flows_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["transfer_txn_code"]
          },
          {
            foreignKeyName: "holding_flows_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["txn_code"]
          },
        ]
      }
      holding_valuations: {
        Row: {
          as_of: string
          created_at: string
          created_by: string | null
          holding_code: string
          profile_code: string
          source: string
          unit_price: number | null
          valuation_code: string
          value: number | null
        }
        Insert: {
          as_of: string
          created_at?: string
          created_by?: string | null
          holding_code: string
          profile_code: string
          source?: string
          unit_price?: number | null
          valuation_code?: string
          value?: number | null
        }
        Update: {
          as_of?: string
          created_at?: string
          created_by?: string | null
          holding_code?: string
          profile_code?: string
          source?: string
          unit_price?: number | null
          valuation_code?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "holding_valuations_holding_fkey"
            columns: ["profile_code", "holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["profile_code", "holding_code"]
          },
          {
            foreignKeyName: "holding_valuations_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      holdings: {
        Row: {
          account_code: string | null
          acquired_on: string | null
          cost_aed: number | null
          created_at: string
          created_by: string | null
          currency: string
          external_ref: string | null
          fineness: number | null
          form: string | null
          grams: number | null
          holding_code: string
          institution: string | null
          karat: number | null
          kind: string
          link_exact: boolean
          link_pattern: string | null
          maturity_on: string | null
          metal: string | null
          name: string
          notes: string | null
          portfolio: string
          principal: number | null
          profile_code: string
          purity: number | null
          rate_pct: number | null
          status: string
          symbol: string | null
          units: number | null
          updated_at: string
        }
        Insert: {
          account_code?: string | null
          acquired_on?: string | null
          cost_aed?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          external_ref?: string | null
          fineness?: number | null
          form?: string | null
          grams?: number | null
          holding_code?: string
          institution?: string | null
          karat?: number | null
          kind?: string
          link_exact?: boolean
          link_pattern?: string | null
          maturity_on?: string | null
          metal?: string | null
          name: string
          notes?: string | null
          portfolio?: string
          principal?: number | null
          profile_code: string
          purity?: number | null
          rate_pct?: number | null
          status?: string
          symbol?: string | null
          units?: number | null
          updated_at?: string
        }
        Update: {
          account_code?: string | null
          acquired_on?: string | null
          cost_aed?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          external_ref?: string | null
          fineness?: number | null
          form?: string | null
          grams?: number | null
          holding_code?: string
          institution?: string | null
          karat?: number | null
          kind?: string
          link_exact?: boolean
          link_pattern?: string | null
          maturity_on?: string | null
          metal?: string | null
          name?: string
          notes?: string | null
          portfolio?: string
          principal?: number | null
          profile_code?: string
          purity?: number | null
          rate_pct?: number | null
          status?: string
          symbol?: string | null
          units?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "holdings_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "holdings_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "holdings_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "holdings_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      insights: {
        Row: {
          body: string
          created_at: string
          data: Json
          dedupe_key: string
          dismissed_at: string | null
          insight_code: string
          kind: string
          profile_code: string
          severity: string
          title: string
          valid_until: string | null
        }
        Insert: {
          body: string
          created_at?: string
          data?: Json
          dedupe_key: string
          dismissed_at?: string | null
          insight_code?: string
          kind: string
          profile_code: string
          severity?: string
          title: string
          valid_until?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          data?: Json
          dedupe_key?: string
          dismissed_at?: string | null
          insight_code?: string
          kind?: string
          profile_code?: string
          severity?: string
          title?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "insights_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      match_reviews: {
        Row: {
          account_code: string | null
          candidates: Json
          created_at: string
          profile_code: string
          reason: string
          resolution: Json | null
          resolved_at: string | null
          resolved_by: string | null
          review_code: string
          status: string
          subject_code: string
          subject_type: string
        }
        Insert: {
          account_code?: string | null
          candidates?: Json
          created_at?: string
          profile_code: string
          reason: string
          resolution?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_code?: string
          status?: string
          subject_code: string
          subject_type: string
        }
        Update: {
          account_code?: string | null
          candidates?: Json
          created_at?: string
          profile_code?: string
          reason?: string
          resolution?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_code?: string
          status?: string
          subject_code?: string
          subject_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_reviews_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "match_reviews_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "match_reviews_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "match_reviews_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      merchant_aliases: {
        Row: {
          alias_key: string
          created_at: string
          merchant_code: string
          source: string
        }
        Insert: {
          alias_key: string
          created_at?: string
          merchant_code: string
          source?: string
        }
        Update: {
          alias_key?: string
          created_at?: string
          merchant_code?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_aliases_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
        ]
      }
      merchant_category_skips: {
        Row: {
          category_set_hash: string | null
          created_at: string
          merchant_code: string
          profile_code: string
          reason: string
          updated_at: string
        }
        Insert: {
          category_set_hash?: string | null
          created_at?: string
          merchant_code: string
          profile_code: string
          reason: string
          updated_at?: string
        }
        Update: {
          category_set_hash?: string | null
          created_at?: string
          merchant_code?: string
          profile_code?: string
          reason?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_category_skips_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "merchant_category_skips_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      merchant_profile_category: {
        Row: {
          category_code: string
          category_set_hash: string | null
          confidence: number | null
          created_at: string
          merchant_code: string
          model: string | null
          profile_code: string
          source: string
          updated_at: string
        }
        Insert: {
          category_code: string
          category_set_hash?: string | null
          confidence?: number | null
          created_at?: string
          merchant_code: string
          model?: string | null
          profile_code: string
          source: string
          updated_at?: string
        }
        Update: {
          category_code?: string
          category_set_hash?: string | null
          confidence?: number | null
          created_at?: string
          merchant_code?: string
          model?: string | null
          profile_code?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_profile_category_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "merchant_profile_category_profile_code_category_code_fkey"
            columns: ["profile_code", "category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "merchant_profile_category_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      merchants: {
        Row: {
          created_at: string
          display_name: string
          merchant_code: string
          merchant_key: string
          variable_amount: boolean
        }
        Insert: {
          created_at?: string
          display_name: string
          merchant_code?: string
          merchant_key: string
          variable_amount?: boolean
        }
        Update: {
          created_at?: string
          display_name?: string
          merchant_code?: string
          merchant_key?: string
          variable_amount?: boolean
        }
        Relationships: []
      }
      metal_prices: {
        Row: {
          aed_per_gram: number
          as_of: string
          created_at: string
          price_code: string
          quote: string
          source: string
          usd_per_oz: number | null
        }
        Insert: {
          aed_per_gram: number
          as_of: string
          created_at?: string
          price_code?: string
          quote: string
          source: string
          usd_per_oz?: number | null
        }
        Update: {
          aed_per_gram?: number
          as_of?: string
          created_at?: string
          price_code?: string
          quote?: string
          source?: string
          usd_per_oz?: number | null
        }
        Relationships: []
      }
      net_worth_snapshots: {
        Row: {
          cash_aed: number
          complete: boolean
          created_at: string
          holdings_aed: number
          net_aed: number
          owed_aed: number
          profile_code: string
          snap_date: string
          snapshot_code: string
          updated_at: string
        }
        Insert: {
          cash_aed: number
          complete: boolean
          created_at?: string
          holdings_aed?: number
          net_aed: number
          owed_aed: number
          profile_code: string
          snap_date: string
          snapshot_code?: string
          updated_at?: string
        }
        Update: {
          cash_aed?: number
          complete?: boolean
          created_at?: string
          holdings_aed?: number
          net_aed?: number
          owed_aed?: number
          profile_code?: string
          snap_date?: string
          snapshot_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "net_worth_snapshots_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      profile_members: {
        Row: {
          created_at: string
          profile_code: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          profile_code: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          profile_code?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_members_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      profile_state: {
        Row: {
          profile_code: string
          rules_version: number
          updated_at: string
        }
        Insert: {
          profile_code: string
          rules_version?: number
          updated_at?: string
        }
        Update: {
          profile_code?: string
          rules_version?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_state_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      profiles: {
        Row: {
          archive_state: Json | null
          archived_at: string | null
          archived_by: string | null
          base_currency: string
          created_at: string
          key: string
          name: string
          profile_code: string
          timezone: string
          updated_at: string
        }
        Insert: {
          archive_state?: Json | null
          archived_at?: string | null
          archived_by?: string | null
          base_currency?: string
          created_at?: string
          key: string
          name: string
          profile_code?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          archive_state?: Json | null
          archived_at?: string | null
          archived_by?: string | null
          base_currency?: string
          created_at?: string
          key?: string
          name?: string
          profile_code?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      recurring_series: {
        Row: {
          amount_cv: number | null
          cadence: string
          created_at: string
          detected_by: string
          expected_amount: number
          first_date: string
          last_amount: number
          last_date: string
          merchant_code: string
          next_expected: string
          occurrences: number
          profile_code: string
          recurring_code: string
          status: string
          updated_at: string
        }
        Insert: {
          amount_cv?: number | null
          cadence: string
          created_at?: string
          detected_by?: string
          expected_amount: number
          first_date: string
          last_amount: number
          last_date: string
          merchant_code: string
          next_expected: string
          occurrences: number
          profile_code: string
          recurring_code?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cv?: number | null
          cadence?: string
          created_at?: string
          detected_by?: string
          expected_amount?: number
          first_date?: string
          last_amount?: number
          last_date?: string
          merchant_code?: string
          next_expected?: string
          occurrences?: number
          profile_code?: string
          recurring_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_series_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "recurring_series_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      security_prices: {
        Row: {
          close: number
          currency: string | null
          fetched_at: string
          price_code: string
          price_date: string
          source: string
          symbol: string
        }
        Insert: {
          close: number
          currency?: string | null
          fetched_at?: string
          price_code?: string
          price_date: string
          source: string
          symbol: string
        }
        Update: {
          close?: number
          currency?: string | null
          fetched_at?: string
          price_code?: string
          price_date?: string
          source?: string
          symbol?: string
        }
        Relationships: []
      }
      service_tokens: {
        Row: {
          created_at: string
          last_used_at: string | null
          name: string
          profile_code: string
          revoked_at: string | null
          scopes: string[]
          token_code: string
          token_hash: string
          token_prefix: string
        }
        Insert: {
          created_at?: string
          last_used_at?: string | null
          name: string
          profile_code: string
          revoked_at?: string | null
          scopes: string[]
          token_code?: string
          token_hash: string
          token_prefix: string
        }
        Update: {
          created_at?: string
          last_used_at?: string | null
          name?: string
          profile_code?: string
          revoked_at?: string | null
          scopes?: string[]
          token_code?: string
          token_hash?: string
          token_prefix?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_tokens_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      sms_messages: {
        Row: {
          account_code: string | null
          amount: number | null
          available_limit: number | null
          bank_code: string | null
          body: string
          body_hash: string
          card_code: string | null
          card_last4: string | null
          client_msg_id: string
          created_at: string
          currency: string | null
          description: string | null
          event_at: string | null
          ignore_reason: string | null
          merchant_raw: string | null
          msg_kind: string | null
          parse_status: string
          parsed_fields: Json
          profile_code: string
          received_at: string
          sender: string
          sms_code: string
          source: string
          template_code: string | null
          template_version: number | null
          updated_at: string
          wallet_pass_name: string | null
        }
        Insert: {
          account_code?: string | null
          amount?: number | null
          available_limit?: number | null
          bank_code?: string | null
          body: string
          body_hash: string
          card_code?: string | null
          card_last4?: string | null
          client_msg_id: string
          created_at?: string
          currency?: string | null
          description?: string | null
          event_at?: string | null
          ignore_reason?: string | null
          merchant_raw?: string | null
          msg_kind?: string | null
          parse_status?: string
          parsed_fields?: Json
          profile_code: string
          received_at: string
          sender: string
          sms_code?: string
          source?: string
          template_code?: string | null
          template_version?: number | null
          updated_at?: string
          wallet_pass_name?: string | null
        }
        Update: {
          account_code?: string | null
          amount?: number | null
          available_limit?: number | null
          bank_code?: string | null
          body?: string
          body_hash?: string
          card_code?: string | null
          card_last4?: string | null
          client_msg_id?: string
          created_at?: string
          currency?: string | null
          description?: string | null
          event_at?: string | null
          ignore_reason?: string | null
          merchant_raw?: string | null
          msg_kind?: string | null
          parse_status?: string
          parsed_fields?: Json
          profile_code?: string
          received_at?: string
          sender?: string
          sms_code?: string
          source?: string
          template_code?: string | null
          template_version?: number | null
          updated_at?: string
          wallet_pass_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_messages_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "sms_messages_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "sms_messages_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "sms_messages_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "sms_messages_card_fkey"
            columns: ["profile_code", "card_code"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["profile_code", "card_code"]
          },
          {
            foreignKeyName: "sms_messages_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "sms_messages_template_code_fkey"
            columns: ["template_code"]
            isOneToOne: false
            referencedRelation: "sms_templates"
            referencedColumns: ["template_code"]
          },
        ]
      }
      sms_templates: {
        Row: {
          active: boolean
          bank_code: string
          body_pattern: string
          created_at: string
          date_format: string | null
          due_on_receipt: boolean
          examples: Json
          field_groups: Json
          msg_kind: string
          name: string
          pays_from_current_account: boolean
          priority: number
          scope_profile_code: string | null
          sender_pattern: string
          source: string
          template_code: string
          updated_at: string
          version: number
        }
        Insert: {
          active?: boolean
          bank_code: string
          body_pattern: string
          created_at?: string
          date_format?: string | null
          due_on_receipt?: boolean
          examples?: Json
          field_groups: Json
          msg_kind: string
          name: string
          pays_from_current_account?: boolean
          priority?: number
          scope_profile_code?: string | null
          sender_pattern?: string
          source?: string
          template_code?: string
          updated_at?: string
          version?: number
        }
        Update: {
          active?: boolean
          bank_code?: string
          body_pattern?: string
          created_at?: string
          date_format?: string | null
          due_on_receipt?: boolean
          examples?: Json
          field_groups?: Json
          msg_kind?: string
          name?: string
          pays_from_current_account?: boolean
          priority?: number
          scope_profile_code?: string | null
          sender_pattern?: string
          source?: string
          template_code?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "sms_templates_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "sms_templates_scope_profile_code_fkey"
            columns: ["scope_profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      statement_lines: {
        Row: {
          account_code: string
          amount_aed: number | null
          amount_original: number
          card_code: string | null
          card_last4: string | null
          country_code: string | null
          created_at: string
          currency_original: string
          description: string
          description_raw: string
          direction: string
          evidence_type: string
          fx_rate: number | null
          is_current: boolean
          kind: string
          legacy_fingerprint: string | null
          line_code: string
          line_key: string
          line_no: number
          occurrence: number
          posting_date: string | null
          profile_code: string
          raw: Json
          source_doc_codes: string[]
          stmt_code: string
          superseded_at: string | null
          txn_date: string
          txn_time: string | null
        }
        Insert: {
          account_code: string
          amount_aed?: number | null
          amount_original: number
          card_code?: string | null
          card_last4?: string | null
          country_code?: string | null
          created_at?: string
          currency_original: string
          description: string
          description_raw: string
          direction: string
          evidence_type: string
          fx_rate?: number | null
          is_current?: boolean
          kind: string
          legacy_fingerprint?: string | null
          line_code?: string
          line_key: string
          line_no: number
          occurrence?: number
          posting_date?: string | null
          profile_code: string
          raw?: Json
          source_doc_codes?: string[]
          stmt_code: string
          superseded_at?: string | null
          txn_date: string
          txn_time?: string | null
        }
        Update: {
          account_code?: string
          amount_aed?: number | null
          amount_original?: number
          card_code?: string | null
          card_last4?: string | null
          country_code?: string | null
          created_at?: string
          currency_original?: string
          description?: string
          description_raw?: string
          direction?: string
          evidence_type?: string
          fx_rate?: number | null
          is_current?: boolean
          kind?: string
          legacy_fingerprint?: string | null
          line_code?: string
          line_key?: string
          line_no?: number
          occurrence?: number
          posting_date?: string | null
          profile_code?: string
          raw?: Json
          source_doc_codes?: string[]
          stmt_code?: string
          superseded_at?: string | null
          txn_date?: string
          txn_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statement_lines_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statement_lines_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statement_lines_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statement_lines_card_fkey"
            columns: ["profile_code", "card_code"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["profile_code", "card_code"]
          },
          {
            foreignKeyName: "statement_lines_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "statement_lines_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statement_lines_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "history_stmt_code"]
          },
          {
            foreignKeyName: "statement_lines_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statement_lines_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["profile_code", "stmt_code"]
          },
        ]
      }
      statement_recon: {
        Row: {
          checks: Json
          computed_at: string
          profile_code: string
          status: string
          stmt_code: string
        }
        Insert: {
          checks: Json
          computed_at?: string
          profile_code: string
          status: string
          stmt_code: string
        }
        Update: {
          checks?: Json
          computed_at?: string
          profile_code?: string
          status?: string
          stmt_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "statement_recon_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "statement_recon_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statement_recon_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "history_stmt_code"]
          },
          {
            foreignKeyName: "statement_recon_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statement_recon_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["profile_code", "stmt_code"]
          },
        ]
      }
      statements: {
        Row: {
          account_code: string
          card_holder: string | null
          card_type: string | null
          closing_balance: number | null
          created_at: string
          credit_limit: number | null
          doc_code: string | null
          due_date: string | null
          kind: string
          metadata: Json
          min_due: number | null
          opening_balance: number | null
          parser_version: string | null
          period_end: string | null
          period_start: string | null
          primary_card_last4: string | null
          profile_code: string
          reference_source: string | null
          sms_code: string | null
          statement_date: string
          statement_reference: string | null
          status: string
          stmt_code: string
          superseded_by: string | null
          total_credits: number | null
          total_debits: number | null
          updated_at: string
          warnings: Json
        }
        Insert: {
          account_code: string
          card_holder?: string | null
          card_type?: string | null
          closing_balance?: number | null
          created_at?: string
          credit_limit?: number | null
          doc_code?: string | null
          due_date?: string | null
          kind: string
          metadata?: Json
          min_due?: number | null
          opening_balance?: number | null
          parser_version?: string | null
          period_end?: string | null
          period_start?: string | null
          primary_card_last4?: string | null
          profile_code: string
          reference_source?: string | null
          sms_code?: string | null
          statement_date: string
          statement_reference?: string | null
          status?: string
          stmt_code?: string
          superseded_by?: string | null
          total_credits?: number | null
          total_debits?: number | null
          updated_at?: string
          warnings?: Json
        }
        Update: {
          account_code?: string
          card_holder?: string | null
          card_type?: string | null
          closing_balance?: number | null
          created_at?: string
          credit_limit?: number | null
          doc_code?: string | null
          due_date?: string | null
          kind?: string
          metadata?: Json
          min_due?: number | null
          opening_balance?: number | null
          parser_version?: string | null
          period_end?: string | null
          period_start?: string | null
          primary_card_last4?: string | null
          profile_code?: string
          reference_source?: string | null
          sms_code?: string | null
          statement_date?: string
          statement_reference?: string | null
          status?: string
          stmt_code?: string
          superseded_by?: string | null
          total_credits?: number | null
          total_debits?: number | null
          updated_at?: string
          warnings?: Json
        }
        Relationships: [
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_doc_fkey"
            columns: ["profile_code", "doc_code"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["profile_code", "doc_code"]
          },
          {
            foreignKeyName: "statements_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "statements_sms_code_fkey"
            columns: ["sms_code"]
            isOneToOne: false
            referencedRelation: "sms_messages"
            referencedColumns: ["sms_code"]
          },
          {
            foreignKeyName: "statements_superseded_by_fkey"
            columns: ["profile_code", "superseded_by"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statements_superseded_by_fkey"
            columns: ["profile_code", "superseded_by"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "history_stmt_code"]
          },
          {
            foreignKeyName: "statements_superseded_by_fkey"
            columns: ["profile_code", "superseded_by"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "statements_superseded_by_fkey"
            columns: ["profile_code", "superseded_by"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["profile_code", "stmt_code"]
          },
        ]
      }
      structured_note_credit_terms: {
        Row: {
          call_dates: string[]
          call_notice_days: number | null
          coupon_frequency: string
          coupon_rate_pct: number
          credit_terms_code: string
          day_count: string
          first_coupon_date: string | null
          interest_start_date: string
          longstop_maturity_date: string | null
          note_code: string
          profile_code: string
          reference_entity: string
          reference_obligation_isin: string | null
          seniority: string | null
          transaction_type: string | null
        }
        Insert: {
          call_dates?: string[]
          call_notice_days?: number | null
          coupon_frequency: string
          coupon_rate_pct: number
          credit_terms_code?: string
          day_count?: string
          first_coupon_date?: string | null
          interest_start_date: string
          longstop_maturity_date?: string | null
          note_code: string
          profile_code: string
          reference_entity: string
          reference_obligation_isin?: string | null
          seniority?: string | null
          transaction_type?: string | null
        }
        Update: {
          call_dates?: string[]
          call_notice_days?: number | null
          coupon_frequency?: string
          coupon_rate_pct?: number
          credit_terms_code?: string
          day_count?: string
          first_coupon_date?: string | null
          interest_start_date?: string
          longstop_maturity_date?: string | null
          note_code?: string
          profile_code?: string
          reference_entity?: string
          reference_obligation_isin?: string | null
          seniority?: string | null
          transaction_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "structured_note_credit_terms_note_fkey"
            columns: ["profile_code", "note_code"]
            isOneToOne: false
            referencedRelation: "structured_notes"
            referencedColumns: ["profile_code", "note_code"]
          },
          {
            foreignKeyName: "structured_note_credit_terms_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      structured_note_events: {
        Row: {
          amount: number
          created_at: string
          delivered_holding_code: string | null
          event_code: string
          kind: string
          note_code: string
          obs_date: string
          pay_date: string
          profile_code: string
          rate_pct: number
          seq: number | null
          settled_at: string | null
          settlement: string
          share_price: number | null
          shares: number | null
          txn_code: string | null
          worst_pct: number | null
          worst_symbol: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          delivered_holding_code?: string | null
          event_code?: string
          kind: string
          note_code: string
          obs_date: string
          pay_date: string
          profile_code: string
          rate_pct: number
          seq?: number | null
          settled_at?: string | null
          settlement?: string
          share_price?: number | null
          shares?: number | null
          txn_code?: string | null
          worst_pct?: number | null
          worst_symbol?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          delivered_holding_code?: string | null
          event_code?: string
          kind?: string
          note_code?: string
          obs_date?: string
          pay_date?: string
          profile_code?: string
          rate_pct?: number
          seq?: number | null
          settled_at?: string | null
          settlement?: string
          share_price?: number | null
          shares?: number | null
          txn_code?: string | null
          worst_pct?: number | null
          worst_symbol?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "structured_note_events_note_fkey"
            columns: ["profile_code", "note_code"]
            isOneToOne: false
            referencedRelation: "structured_notes"
            referencedColumns: ["profile_code", "note_code"]
          },
          {
            foreignKeyName: "structured_note_events_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "structured_note_events_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "structured_note_events_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "structured_note_events_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["transfer_txn_code"]
          },
          {
            foreignKeyName: "structured_note_events_txn_code_fkey"
            columns: ["txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["txn_code"]
          },
        ]
      }
      structured_note_observations: {
        Row: {
          autocall_amount_pct: number | null
          autocall_trigger_pct: number | null
          coupon_barrier_pct: number | null
          coupon_memory: boolean
          coupon_rate_pct: number | null
          note_code: string
          obs_date: string
          observation_code: string
          pay_date: string
          profile_code: string
          seq: number
        }
        Insert: {
          autocall_amount_pct?: number | null
          autocall_trigger_pct?: number | null
          coupon_barrier_pct?: number | null
          coupon_memory?: boolean
          coupon_rate_pct?: number | null
          note_code: string
          obs_date: string
          observation_code?: string
          pay_date: string
          profile_code: string
          seq: number
        }
        Update: {
          autocall_amount_pct?: number | null
          autocall_trigger_pct?: number | null
          coupon_barrier_pct?: number | null
          coupon_memory?: boolean
          coupon_rate_pct?: number | null
          note_code?: string
          obs_date?: string
          observation_code?: string
          pay_date?: string
          profile_code?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "structured_note_observations_note_fkey"
            columns: ["profile_code", "note_code"]
            isOneToOne: false
            referencedRelation: "structured_notes"
            referencedColumns: ["profile_code", "note_code"]
          },
          {
            foreignKeyName: "structured_note_observations_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      structured_note_payout_branches: {
        Row: {
          branch_code: string
          intercept_pct: number
          min_worst_pct: number
          note_code: string
          profile_code: string
          settlement: string
          slope: number
        }
        Insert: {
          branch_code?: string
          intercept_pct: number
          min_worst_pct: number
          note_code: string
          profile_code: string
          settlement: string
          slope: number
        }
        Update: {
          branch_code?: string
          intercept_pct?: number
          min_worst_pct?: number
          note_code?: string
          profile_code?: string
          settlement?: string
          slope?: number
        }
        Relationships: [
          {
            foreignKeyName: "structured_note_payout_branches_note_fkey"
            columns: ["profile_code", "note_code"]
            isOneToOne: false
            referencedRelation: "structured_notes"
            referencedColumns: ["profile_code", "note_code"]
          },
          {
            foreignKeyName: "structured_note_payout_branches_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      structured_note_underlyings: {
        Row: {
          bloomberg_code: string | null
          exchange: string | null
          initial_level: number
          isin: string | null
          name: string
          note_code: string
          ordinal: number
          profile_code: string
          symbol: string
          underlying_code: string
        }
        Insert: {
          bloomberg_code?: string | null
          exchange?: string | null
          initial_level: number
          isin?: string | null
          name: string
          note_code: string
          ordinal: number
          profile_code: string
          symbol: string
          underlying_code?: string
        }
        Update: {
          bloomberg_code?: string | null
          exchange?: string | null
          initial_level?: number
          isin?: string | null
          name?: string
          note_code?: string
          ordinal?: number
          profile_code?: string
          symbol?: string
          underlying_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "structured_note_underlyings_note_fkey"
            columns: ["profile_code", "note_code"]
            isOneToOne: false
            referencedRelation: "structured_notes"
            referencedColumns: ["profile_code", "note_code"]
          },
          {
            foreignKeyName: "structured_note_underlyings_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      structured_notes: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          denomination: number
          ended_on: string | null
          extracted_terms: Json | null
          final_valuation_date: string | null
          funding_account_code: string | null
          guarantor: string | null
          holding_code: string
          invested_amount: number
          isin: string | null
          issue_date: string | null
          issue_price_pct: number
          issuer: string | null
          maturity_date: string
          nominal: number
          note_code: string
          note_type: string
          product_name: string
          profile_code: string
          purchase_price_pct: number
          purchase_txn_code: string | null
          status: string
          strike_date: string | null
          termsheet_filename: string | null
          termsheet_path: string | null
          trade_date: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency: string
          denomination: number
          ended_on?: string | null
          extracted_terms?: Json | null
          final_valuation_date?: string | null
          funding_account_code?: string | null
          guarantor?: string | null
          holding_code: string
          invested_amount: number
          isin?: string | null
          issue_date?: string | null
          issue_price_pct: number
          issuer?: string | null
          maturity_date: string
          nominal: number
          note_code?: string
          note_type?: string
          product_name: string
          profile_code: string
          purchase_price_pct: number
          purchase_txn_code?: string | null
          status?: string
          strike_date?: string | null
          termsheet_filename?: string | null
          termsheet_path?: string | null
          trade_date: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          denomination?: number
          ended_on?: string | null
          extracted_terms?: Json | null
          final_valuation_date?: string | null
          funding_account_code?: string | null
          guarantor?: string | null
          holding_code?: string
          invested_amount?: number
          isin?: string | null
          issue_date?: string | null
          issue_price_pct?: number
          issuer?: string | null
          maturity_date?: string
          nominal?: number
          note_code?: string
          note_type?: string
          product_name?: string
          profile_code?: string
          purchase_price_pct?: number
          purchase_txn_code?: string | null
          status?: string
          strike_date?: string | null
          termsheet_filename?: string | null
          termsheet_path?: string | null
          trade_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "structured_notes_account_fkey"
            columns: ["profile_code", "funding_account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "structured_notes_account_fkey"
            columns: ["profile_code", "funding_account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "structured_notes_account_fkey"
            columns: ["profile_code", "funding_account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "structured_notes_holding_fkey"
            columns: ["profile_code", "holding_code"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["profile_code", "holding_code"]
          },
          {
            foreignKeyName: "structured_notes_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "structured_notes_purchase_txn_code_fkey"
            columns: ["purchase_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "structured_notes_purchase_txn_code_fkey"
            columns: ["purchase_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["txn_code"]
          },
          {
            foreignKeyName: "structured_notes_purchase_txn_code_fkey"
            columns: ["purchase_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["transfer_txn_code"]
          },
          {
            foreignKeyName: "structured_notes_purchase_txn_code_fkey"
            columns: ["purchase_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["txn_code"]
          },
        ]
      }
      transaction_evidence: {
        Row: {
          created_at: string
          deactivated_at: string | null
          evidence_code: string
          evidence_type: string
          is_active: boolean
          is_locked: boolean
          line_code: string | null
          method: string
          profile_code: string
          role: string
          score: number | null
          sms_code: string | null
          txn_code: string
        }
        Insert: {
          created_at?: string
          deactivated_at?: string | null
          evidence_code?: string
          evidence_type: string
          is_active?: boolean
          is_locked?: boolean
          line_code?: string | null
          method: string
          profile_code: string
          role?: string
          score?: number | null
          sms_code?: string | null
          txn_code: string
        }
        Update: {
          created_at?: string
          deactivated_at?: string | null
          evidence_code?: string
          evidence_type?: string
          is_active?: boolean
          is_locked?: boolean
          line_code?: string | null
          method?: string
          profile_code?: string
          role?: string
          score?: number | null
          sms_code?: string | null
          txn_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_evidence_line_fkey"
            columns: ["profile_code", "line_code"]
            isOneToOne: false
            referencedRelation: "statement_lines"
            referencedColumns: ["profile_code", "line_code"]
          },
          {
            foreignKeyName: "transaction_evidence_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "transaction_evidence_sms_fkey"
            columns: ["profile_code", "sms_code"]
            isOneToOne: false
            referencedRelation: "sms_messages"
            referencedColumns: ["profile_code", "sms_code"]
          },
          {
            foreignKeyName: "transaction_evidence_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transaction_evidence_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transaction_evidence_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "transaction_evidence_txn_fkey"
            columns: ["profile_code", "txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
        ]
      }
      transactions: {
        Row: {
          account_code: string
          amount_aed: number | null
          amount_aed_is_estimate: boolean
          amount_original: number
          amount_source: string
          auth_amount: number | null
          card_code: string | null
          created_at: string
          currency_original: string
          description: string
          direction: string
          effective_category_code: string | null
          exclude_from_spend: boolean
          fx_rate: number | null
          kind: string
          leg_of_txn_code: string | null
          manual_at: string | null
          manual_category_code: string | null
          merchant_category_code: string | null
          merchant_category_source: string | null
          merchant_code: string | null
          notes: string | null
          posting_date: string | null
          profile_code: string
          recurring_code: string | null
          related_txn_code: string | null
          rule_category_code: string | null
          rule_code: string | null
          rules_version: number
          status: string
          stmt_code: string | null
          txn_at: string | null
          txn_code: string
          txn_date: string
          updated_at: string
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          account_code: string
          amount_aed?: number | null
          amount_aed_is_estimate?: boolean
          amount_original: number
          amount_source: string
          auth_amount?: number | null
          card_code?: string | null
          created_at?: string
          currency_original: string
          description: string
          direction: string
          effective_category_code?: string | null
          exclude_from_spend?: boolean
          fx_rate?: number | null
          kind: string
          leg_of_txn_code?: string | null
          manual_at?: string | null
          manual_category_code?: string | null
          merchant_category_code?: string | null
          merchant_category_source?: string | null
          merchant_code?: string | null
          notes?: string | null
          posting_date?: string | null
          profile_code: string
          recurring_code?: string | null
          related_txn_code?: string | null
          rule_category_code?: string | null
          rule_code?: string | null
          rules_version?: number
          status?: string
          stmt_code?: string | null
          txn_at?: string | null
          txn_code?: string
          txn_date: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          account_code?: string
          amount_aed?: number | null
          amount_aed_is_estimate?: boolean
          amount_original?: number
          amount_source?: string
          auth_amount?: number | null
          card_code?: string | null
          created_at?: string
          currency_original?: string
          description?: string
          direction?: string
          effective_category_code?: string | null
          exclude_from_spend?: boolean
          fx_rate?: number | null
          kind?: string
          leg_of_txn_code?: string | null
          manual_at?: string | null
          manual_category_code?: string | null
          merchant_category_code?: string | null
          merchant_category_source?: string | null
          merchant_code?: string | null
          notes?: string | null
          posting_date?: string | null
          profile_code?: string
          recurring_code?: string | null
          related_txn_code?: string | null
          rule_category_code?: string | null
          rule_code?: string | null
          rules_version?: number
          status?: string
          stmt_code?: string | null
          txn_at?: string | null
          txn_code?: string
          txn_date?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_card_fkey"
            columns: ["profile_code", "card_code"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["profile_code", "card_code"]
          },
          {
            foreignKeyName: "transactions_leg_of_fkey"
            columns: ["profile_code", "leg_of_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_leg_of_fkey"
            columns: ["profile_code", "leg_of_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_leg_of_fkey"
            columns: ["profile_code", "leg_of_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "transactions_leg_of_fkey"
            columns: ["profile_code", "leg_of_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_manual_category_code_fkey"
            columns: ["profile_code", "manual_category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_merchant_category_code_fkey"
            columns: ["profile_code", "merchant_category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_rule_category_code_fkey"
            columns: ["profile_code", "rule_category_code"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["profile_code", "category_code"]
          },
          {
            foreignKeyName: "transactions_recurring_fkey"
            columns: ["profile_code", "recurring_code"]
            isOneToOne: false
            referencedRelation: "recurring_series"
            referencedColumns: ["profile_code", "recurring_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_rule_fkey"
            columns: ["profile_code", "rule_code"]
            isOneToOne: false
            referencedRelation: "category_rules"
            referencedColumns: ["profile_code", "rule_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "history_stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["profile_code", "stmt_code"]
          },
        ]
      }
    }
    Views: {
      v_account_balances: {
        Row: {
          account_code: string | null
          activity_aed: number | null
          anchor_balance: number | null
          anchor_date: string | null
          anchor_kind: string | null
          anchor_stmt_code: string | null
          has_estimate: boolean | null
          outstanding_aed: number | null
          profile_code: string | null
          unpriced_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      v_bank_balances: {
        Row: {
          account_code: string | null
          anchor_balance: number | null
          anchor_source: string | null
          as_of: string | null
          balance: number | null
          balance_aed: number | null
          bank_code: string | null
          checkpoint_code: string | null
          currency: string | null
          is_stale: boolean | null
          kind: string | null
          profile_code: string | null
          unpriced_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "accounts_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      v_cash_flow: {
        Row: {
          account_code: string | null
          amount_aed: number | null
          flow: string | null
          holding_code: string | null
          instrument: string | null
          profile_code: string | null
          txn_code: string | null
          txn_date: string | null
        }
        Relationships: []
      }
      v_sms_statements: {
        Row: {
          account_code: string | null
          activity_aed: number | null
          expected_closing: number | null
          history_stmt_code: string | null
          ledger_gap: number | null
          opening_balance: number | null
          opening_basis: string | null
          opening_date: string | null
          profile_code: string | null
          recon_checks: Json | null
          recon_status: string | null
          stmt_code: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      v_spend: {
        Row: {
          account_code: string | null
          amount_aed_is_estimate: boolean | null
          amount_original: number | null
          card_code: string | null
          category_code: string | null
          currency_original: string | null
          description: string | null
          instrument: string | null
          kind: string | null
          merchant_code: string | null
          profile_code: string | null
          spend_aed: number | null
          status: string | null
          txn_at: string | null
          txn_code: string | null
          txn_date: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_card_fkey"
            columns: ["profile_code", "card_code"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["profile_code", "card_code"]
          },
          {
            foreignKeyName: "transactions_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      v_statement_payments: {
        Row: {
          account_code: string | null
          amount_paid: number | null
          payment_status: string | null
          profile_code: string | null
          stmt_code: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "statements_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
        ]
      }
      v_transactions: {
        Row: {
          account_code: string | null
          account_kind: string | null
          account_nickname: string | null
          amount_aed: number | null
          amount_aed_is_estimate: boolean | null
          amount_original: number | null
          amount_source: string | null
          auth_amount: number | null
          bank_code: string | null
          card_code: string | null
          card_last4: string | null
          category_code: string | null
          category_color: string | null
          category_kind: string | null
          category_name: string | null
          category_source: string | null
          created_at: string | null
          currency_original: string | null
          description: string | null
          direction: string | null
          exclude_from_spend: boolean | null
          fx_rate: number | null
          has_sms: boolean | null
          has_statement: boolean | null
          holding_code: string | null
          holding_name: string | null
          in_spending: boolean | null
          kind: string | null
          merchant_code: string | null
          merchant_name: string | null
          notes: string | null
          posting_date: string | null
          profile_code: string | null
          related_txn_code: string | null
          status: string | null
          stmt_code: string | null
          transfer_bank_code: string | null
          transfer_card_last4: string | null
          transfer_txn_code: string | null
          txn_at: string | null
          txn_code: string | null
          txn_date: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_bank_code_fkey"
            columns: ["bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "accounts_bank_code_fkey"
            columns: ["transfer_bank_code"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["bank_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["profile_code", "account_code"]
            isOneToOne: false
            referencedRelation: "v_bank_balances"
            referencedColumns: ["profile_code", "account_code"]
          },
          {
            foreignKeyName: "transactions_card_fkey"
            columns: ["profile_code", "card_code"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["profile_code", "card_code"]
          },
          {
            foreignKeyName: "transactions_merchant_code_fkey"
            columns: ["merchant_code"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["merchant_code"]
          },
          {
            foreignKeyName: "transactions_profile_code_fkey"
            columns: ["profile_code"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_spend"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "transfer_txn_code"]
          },
          {
            foreignKeyName: "transactions_related_txn_fkey"
            columns: ["profile_code", "related_txn_code"]
            isOneToOne: false
            referencedRelation: "v_transactions"
            referencedColumns: ["profile_code", "txn_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "history_stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_sms_statements"
            referencedColumns: ["profile_code", "stmt_code"]
          },
          {
            foreignKeyName: "transactions_stmt_fkey"
            columns: ["profile_code", "stmt_code"]
            isOneToOne: false
            referencedRelation: "v_statement_payments"
            referencedColumns: ["profile_code", "stmt_code"]
          },
        ]
      }
    }
    Functions: {
      account_ledger: {
        Args: {
          p_account_code: string
          p_from: string
          p_profile_code: string
          p_to: string
        }
        Returns: Json
      }
      activity_day_totals: {
        Args: { p_days?: string[]; p_filter?: Json; p_profile_code: string }
        Returns: {
          has_estimate: boolean
          net_aed: string
          txn_count: number
          txn_date: string
          unpriced_count: number
        }[]
      }
      activity_export: {
        Args: {
          p_filter?: Json
          p_profile_code: string
          p_txn_codes?: string[]
        }
        Returns: Json
      }
      activity_selection_summary: {
        Args: {
          p_filter?: Json
          p_profile_code: string
          p_txn_codes?: string[]
        }
        Returns: Json
      }
      activity_summary: {
        Args: {
          p_account_code?: string
          p_card_code?: string
          p_category_code?: string
          p_from?: string
          p_profile_code: string
          p_q?: string
          p_scope?: string
          p_source?: string
          p_status?: string
          p_to?: string
          p_uncategorized?: boolean
        }
        Returns: Json
      }
      add_account_entry: {
        Args: {
          p_account_code: string
          p_amount: string
          p_description?: string
          p_direction: string
          p_entry_date: string
          p_profile_code: string
        }
        Returns: string
      }
      add_holding_attachment: {
        Args: {
          p_caption?: string
          p_file_name: string
          p_holding_code: string
          p_profile_code: string
          p_storage_path: string
        }
        Returns: string
      }
      add_holding_flow: {
        Args: {
          p_amount: string
          p_amount_aed?: string
          p_flow_date: string
          p_holding_code: string
          p_kind: string
          p_notes?: string
          p_profile_code: string
        }
        Returns: string
      }
      add_profile_member: {
        Args: { p_email: string; p_profile_code: string; p_role?: string }
        Returns: string
      }
      add_replacement_card: {
        Args: {
          p_card_code: string
          p_new_last4: string
          p_profile_code: string
        }
        Returns: Json
      }
      anomalies: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: {
          amount: number
          baseline_mean: number
          baseline_scope: string
          baseline_sd: number
          category_code: string
          category_name: string
          description: string
          merchant_code: string
          merchant_name: string
          reason: string
          times_usual: number
          txn_code: string
          txn_date: string
        }[]
      }
      apply_llm_suggestions: {
        Args: {
          p_category_set_hash: string
          p_merchant_codes?: string[]
          p_model: string
          p_profile_code: string
          p_suggestions: Json
        }
        Returns: number
      }
      authenticate_service_token: {
        Args: { p_profile_key?: string; p_scope: string; p_token: string }
        Returns: string
      }
      bank_balance_series: {
        Args: {
          p_account_code: string
          p_from: string
          p_profile_code: string
          p_to: string
        }
        Returns: Json
      }
      begin_document_parse: {
        Args: { p_attempt?: number; p_doc_code: string }
        Returns: Json
      }
      broker_accounts_summary: {
        Args: { p_profile_code: string }
        Returns: Json
      }
      broker_portfolio: {
        Args: { p_account_code: string; p_profile_code: string }
        Returns: Json
      }
      broker_position_detail: {
        Args: { p_account_code: string; p_isin: string; p_profile_code: string }
        Returns: Json
      }
      budget_status: {
        Args: {
          p_include_inactive?: boolean
          p_month?: string
          p_profile_code: string
        }
        Returns: {
          account_code: string
          account_name: string
          bank_code: string
          budget_aed: number
          budget_code: string
          category_code: string
          category_name: string
          color_token: string
          effective_from: string
          effective_to: string
          expected_aed: number
          expected_share: number
          is_effective: boolean
          over_pace_aed: number
          projected_aed: number
          share_used: number
          spent_aed: number
        }[]
      }
      bulk_update_transactions: {
        Args: {
          p_filter?: Json
          p_patch: Json
          p_profile_code: string
          p_txn_codes?: string[]
        }
        Returns: number
      }
      cancel_profile_invite: {
        Args: { p_email: string; p_profile_code: string }
        Returns: undefined
      }
      cancel_structured_note: {
        Args: { p_holding_code: string; p_profile_code: string }
        Returns: undefined
      }
      cash_flow: {
        Args: {
          p_account_code?: string
          p_from: string
          p_profile_code: string
          p_to: string
        }
        Returns: {
          amount_aed: number
          flow: string
          is_partial: boolean
          month: string
          txn_count: number
        }[]
      }
      cash_flow_savings: {
        Args: {
          p_account_code?: string
          p_from: string
          p_profile_code: string
          p_to: string
        }
        Returns: Json
      }
      cash_position: { Args: { p_profile_code: string }; Returns: Json }
      category_breakdown: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: {
          amount: number
          category_code: string
          change: number
          color_token: string
          name: string
          prev_amount: number
          share: number
          txn_count: number
        }[]
      }
      close_holding: {
        Args: { p_holding_code: string; p_profile_code: string }
        Returns: undefined
      }
      create_bank_account: {
        Args: {
          p_account_ref: string
          p_bank_code: string
          p_currency?: string
          p_kind: string
          p_nickname?: string
          p_profile_code: string
        }
        Returns: string
      }
      create_profile: {
        Args: { p_key: string; p_name: string }
        Returns: string
      }
      create_service_token: {
        Args: { p_name: string; p_profile_code: string; p_scopes: string[] }
        Returns: Json
      }
      create_structured_note: {
        Args: { p_draft: Json; p_profile_code: string }
        Returns: string
      }
      daily_spend: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: {
          amount: number
          day: string
          txn_count: number
        }[]
      }
      delete_profile: {
        Args: { p_confirm_key: string; p_profile_code: string }
        Returns: Json
      }
      dismiss_anomaly: {
        Args: { p_profile_code: string; p_txn_code: string }
        Returns: undefined
      }
      drain_dlq: { Args: { p_queue: string }; Returns: number }
      dubai_date: { Args: { ts: string }; Returns: string }
      fail_document: {
        Args: {
          p_doc_code: string
          p_error: string
          p_error_code: string
          p_permanent: boolean
        }
        Returns: undefined
      }
      filter_meta: { Args: { p_profile_code: string }; Returns: Json }
      fx_spend: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: {
          amount_aed: number
          amount_original: number
          currency: string
          estimated_share: number
          implied_rate: number
          txn_count: number
        }[]
      }
      gen_code: { Args: { prefix: string }; Returns: string }
      holding_detail: {
        Args: { p_holding_code: string; p_profile_code: string }
        Returns: Json
      }
      holding_returns: {
        Args: { p_period?: string; p_profile_code: string }
        Returns: Json
      }
      holdings_valuation: { Args: { p_profile_code: string }; Returns: Json }
      holdings_value_series: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: Json
      }
      hour_weekday_pattern: {
        Args: { p_from: string; p_profile_code: string; p_to: string }
        Returns: {
          amount: number
          dow: number
          hour: number
          txn_count: number
        }[]
      }
      import_broker_data: {
        Args: { p_data: Json; p_profile_code: string; p_provider: string }
        Returns: Json
      }
      import_holding_data: {
        Args: {
          p_currency: string
          p_external_ref: string
          p_institution: string
          p_premiums?: Json
          p_profile_code: string
          p_started_on: string
          p_valuations: Json
        }
        Returns: Json
      }
      import_zerodha_data: {
        Args: { p_data: Json; p_profile_code: string }
        Returns: Json
      }
      india_overview: {
        Args: { p_period?: string; p_profile_code: string }
        Returns: Json
      }
      ingest_parsed_document: {
        Args: { p_doc_code: string; p_payload: Json }
        Returns: Json
      }
      ingest_sms: {
        Args: { p_messages: Json; p_profile_code: string }
        Returns: Json
      }
      ingest_wallet_transactions: {
        Args: { p_items: Json; p_profile_code: string }
        Returns: Json
      }
      link_transaction: {
        Args: {
          p_holding_code: string
          p_kind?: string
          p_profile_code: string
          p_txn_code: string
        }
        Returns: string
      }
      list_profile_members: {
        Args: { p_profile_code: string }
        Returns: {
          created_at: string
          email: string
          pending: boolean
          role: string
          user_id: string
        }[]
      }
      list_profile_secrets: {
        Args: { p_profile_code: string }
        Returns: {
          key: string
          updated_at: string
        }[]
      }
      log_document_event: {
        Args: {
          p_detail?: Json
          p_doc_code: string
          p_level: string
          p_message: string
          p_profile_code: string
          p_stage: string
        }
        Returns: string
      }
      mark_sms_not_transaction: {
        Args: { p_sms_code: string }
        Returns: boolean
      }
      mcp_authorization_details: {
        Args: { p_client_id: string; p_redirect_uri: string }
        Returns: Json
      }
      mcp_authorize: {
        Args: {
          p_can_write: boolean
          p_client_id: string
          p_code_challenge: string
          p_profile_code: string
          p_redirect_uri: string
          p_resource: string
        }
        Returns: string
      }
      mcp_call: {
        Args: {
          p_access_hash: string
          p_args?: Json
          p_idempotency_key?: string
          p_resource: string
          p_tool: string
        }
        Returns: Json
      }
      mcp_connections: { Args: never; Returns: Json }
      mcp_disconnect: {
        Args: { p_connection_code: string }
        Returns: undefined
      }
      mcp_exchange_code: {
        Args: {
          p_access_hash: string
          p_client_id: string
          p_code_challenge: string
          p_code_hash: string
          p_redirect_uri: string
          p_refresh_hash: string
          p_resource: string
        }
        Returns: Json
      }
      mcp_refresh: {
        Args: {
          p_client_id: string
          p_new_access_hash: string
          p_new_refresh_hash: string
          p_refresh_hash: string
          p_resource: string
        }
        Returns: Json
      }
      mcp_register_client: {
        Args: { p_client_name: string; p_redirect_uris: string[] }
        Returns: Json
      }
      mcp_revoke_token: { Args: { p_token_hash: string }; Returns: undefined }
      mcp_session: {
        Args: { p_access_hash: string; p_resource: string }
        Returns: Json
      }
      merchant_context: {
        Args: { p_merchant_code: string; p_profile_code: string }
        Returns: Json
      }
      merchant_key: { Args: { p: string }; Returns: string }
      merchant_leaderboard: {
        Args: {
          p_from: string
          p_limit?: number
          p_profile_code: string
          p_to: string
        }
        Returns: {
          amount: number
          avg_amount: number
          category_code: string
          category_name: string
          last_date: string
          merchant_code: string
          merchant_name: string
          txn_count: number
        }[]
      }
      merchant_search: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_profile_code: string
          p_q: string
        }
        Returns: {
          display_name: string
          last_date: string
          manual_category_code: string
          merchant_code: string
          merchant_key: string
          txn_count: number
        }[]
      }
      metal_price_series: {
        Args: { p_from: string; p_quote: string; p_to: string }
        Returns: Json
      }
      month_to_date_end: {
        Args: { p_month: string; p_today: string; p_viewed_month: string }
        Returns: string
      }
      net_worth: { Args: { p_profile_code: string }; Returns: Json }
      net_worth_series: {
        Args: { p_months?: number; p_profile_code: string }
        Returns: Json
      }
      ops_health: { Args: never; Returns: Json }
      overview: {
        Args: { p_month?: string; p_profile_code: string }
        Returns: Json
      }
      prev_month_to_date_end: {
        Args: { p_month: string; p_today: string }
        Returns: string
      }
      preview_rule: {
        Args: {
          p_category_code: string
          p_conditions?: Json
          p_match_type: string
          p_pattern: string
          p_priority?: number
          p_profile_code: string
          p_rule_code?: string
        }
        Returns: Json
      }
      price_symbols: {
        Args: { p_profile_code?: string }
        Returns: {
          first_date: string
          from_date: string
          last_date: string
          symbol: string
        }[]
      }
      promote_sms_template: {
        Args: { p_template_code: string }
        Returns: undefined
      }
      propose_sms_template: {
        Args: { p_sms_code: string; p_template: Json }
        Returns: string
      }
      queue_delete: {
        Args: { p_msg_id: number; p_queue: string }
        Returns: boolean
      }
      queue_read: {
        Args: { p_qty: number; p_queue: string; p_vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      queue_send: {
        Args: { p_delay?: number; p_message: Json; p_queue: string }
        Returns: number
      }
      queue_to_dlq: {
        Args: {
          p_message: Json
          p_msg_id: number
          p_queue: string
          p_reason: string
        }
        Returns: undefined
      }
      record_balance: {
        Args: {
          p_account_code: string
          p_as_of?: string
          p_balance: string
          p_profile_code: string
        }
        Returns: string
      }
      record_broker_sync_error: {
        Args: { p_error: string; p_profile_code: string; p_provider: string }
        Returns: undefined
      }
      record_broker_terms_tried: {
        Args: { p_account_code: string; p_isin: string }
        Returns: undefined
      }
      record_holding_value: {
        Args: {
          p_as_of?: string
          p_holding_code: string
          p_profile_code: string
          p_unit_price?: string
          p_value?: string
        }
        Returns: string
      }
      record_metal_prices: { Args: { p_quotes: Json }; Returns: Json }
      record_security_prices: {
        Args: { p_rows: Json; p_source?: string }
        Returns: number
      }
      recurring_list: {
        Args: { p_profile_code: string }
        Returns: {
          annual_cost: number
          cadence: string
          category_name: string
          expected_amount: number
          last_amount: number
          last_date: string
          merchant_code: string
          merchant_name: string
          next_expected: string
          occurrences: number
          price_change: number
          recurring_code: string
          status: string
        }[]
      }
      reject_merchant_suggestion: {
        Args: { p_merchant_code: string; p_profile_code: string }
        Returns: undefined
      }
      remove_account_entry: {
        Args: { p_entry_code: string; p_profile_code: string }
        Returns: undefined
      }
      remove_holding_attachment: {
        Args: { p_attachment_code: string; p_profile_code: string }
        Returns: string
      }
      remove_holding_flow: {
        Args: { p_flow_code: string; p_profile_code: string }
        Returns: undefined
      }
      remove_profile_member: {
        Args: { p_profile_code: string; p_user_id: string }
        Returns: undefined
      }
      requeue_dlq: {
        Args: { p_limit?: number; p_queue: string }
        Returns: number
      }
      requeue_documents: {
        Args: { p_doc_codes?: string[]; p_profile_code: string }
        Returns: number
      }
      resolve_review: {
        Args: { p_action: Json; p_review_code: string }
        Returns: Json
      }
      restore_profile: { Args: { p_profile_code: string }; Returns: Json }
      resubmit_document: {
        Args: { p_doc_code: string; p_profile_code: string }
        Returns: Json
      }
      retry_sms_fallback: {
        Args: { p_review_code: string }
        Returns: undefined
      }
      reuse_sms_proposal: { Args: { p_sms_code: string }; Returns: string }
      review_context: {
        Args: { p_profile_code: string; p_review_codes: string[] }
        Returns: {
          candidates: Json
          line: Json
          review_code: string
          sms: Json
          statement: Json
          template: Json
          txn: Json
        }[]
      }
      revoke_service_token: {
        Args: { p_token_code: string }
        Returns: undefined
      }
      save_holding: {
        Args: {
          p_acquired_on?: string
          p_cost_aed?: string
          p_currency?: string
          p_fineness?: number
          p_form?: string
          p_grams?: string
          p_holding_code?: string
          p_institution?: string
          p_karat?: number
          p_kind?: string
          p_link_exact?: boolean
          p_link_pattern?: string
          p_maturity_on?: string
          p_metal?: string
          p_name: string
          p_notes?: string
          p_principal?: string
          p_profile_code: string
          p_purity?: string
          p_rate_pct?: string
          p_symbol?: string
          p_units?: string
        }
        Returns: string
      }
      save_mailbox_sync_state: {
        Args: {
          p_last_synced_at?: string
          p_mailbox_code: string
          p_patch: Json
          p_watch_expires_at?: string
        }
        Returns: Json
      }
      set_mailbox_secret: {
        Args: { p_key: string; p_mailbox_code: string; p_value: string }
        Returns: undefined
      }
      set_profile_secret: {
        Args: { p_key: string; p_profile_code: string; p_value: string }
        Returns: undefined
      }
      set_sms_template_active: {
        Args: { p_active: boolean; p_template_code: string }
        Returns: undefined
      }
      set_transaction_category: {
        Args: {
          p_apply_to_merchant?: boolean
          p_category_code: string
          p_txn_code: string
        }
        Returns: undefined
      }
      set_transactions_category: {
        Args: { p_category_code: string; p_txn_codes: string[] }
        Returns: number
      }
      settle_structured_notes: { Args: never; Returns: number }
      spend_breakdown: {
        Args: {
          p_bank_codes?: string[]
          p_card_codes?: string[]
          p_category_codes?: string[]
          p_from: string
          p_group_by: string
          p_instruments?: string[]
          p_profile_code: string
          p_q?: string
          p_to: string
          p_top_n?: number
        }
        Returns: Json
      }
      spend_pace: {
        Args: { p_month?: string; p_profile_code: string; p_today?: string }
        Returns: Json
      }
      spend_series: {
        Args: {
          p_bank_codes?: string[]
          p_card_codes?: string[]
          p_category_codes?: string[]
          p_from: string
          p_grain?: string
          p_group?: string
          p_instruments?: string[]
          p_profile_code: string
          p_q?: string
          p_to: string
          p_top?: number
        }
        Returns: {
          amount: number
          bucket: string
          color_token: string
          group_key: string
          group_label: string
          txn_count: number
        }[]
      }
      statement_cycles: {
        Args: { p_limit?: number; p_profile_code: string }
        Returns: {
          account_code: string
          amount_paid: string
          bank_code: string
          card_last4: string
          closing_balance: number
          credit_limit: number
          credits: number
          debits: number
          doc_code: string
          due_date: string
          from_sms: boolean
          kind: string
          line_count: number
          logo_path: string
          min_due: number
          payment_status: string
          period_end: string
          period_start: string
          recon_checks: Json
          recon_status: string
          statement_date: string
          stmt_code: string
          utilisation: number
        }[]
      }
      statement_detail: {
        Args: { p_profile_code: string; p_stmt_code: string }
        Returns: Json
      }
      structured_note_detail: {
        Args: { p_holding_code: string; p_profile_code: string }
        Returns: Json
      }
      structured_notes_summary: {
        Args: { p_profile_code: string }
        Returns: Json
      }
      track_account_as_investment: {
        Args: {
          p_account_code: string
          p_name?: string
          p_profile_code: string
          p_rate_pct?: string
        }
        Returns: string
      }
      upsert_fx_rates: {
        Args: { p_as_of: string; p_rates: Json; p_source: string }
        Returns: Json
      }
      worker_document_context: { Args: { p_doc_code: string }; Returns: Json }
      worker_llm_context: {
        Args: { p_merchant_codes: string[]; p_profile_code: string }
        Returns: Json
      }
      worker_mailbox_secret: {
        Args: { p_key: string; p_mailbox_code: string }
        Returns: string
      }
      worker_sms_context: { Args: { p_sms_code: string }; Returns: Json }
      yoy_compare: {
        Args: { p_profile_code: string; p_year?: number }
        Returns: {
          last_year: number
          month: number
          this_year: number
        }[]
      }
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
  public: {
    Enums: {},
  },
} as const


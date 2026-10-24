// lib/contactService.ts

import { API_URL, apiErrorText } from './api-client';

interface ContactFormData {
  name: string;
  email: string;
  subject: string;
  message: string;
}

class ContactService {
  async submitContactForm(formData: ContactFormData): Promise<{ success: boolean; message: string }> {
    try {
      const response = await fetch(`${API_URL}/contact`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(apiErrorText(error.detail, 'Failed to submit contact form'));
      }

      const result = (await response.json()) as { message?: string };
      return {
        success: true,
        message: result.message || 'Message sent successfully!',
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to send message. Please try again.';
      console.error('Contact form error:', error);
      return {
        success: false,
        message,
      };
    }
  }
}

export const contactService = new ContactService();
export type { ContactFormData };
